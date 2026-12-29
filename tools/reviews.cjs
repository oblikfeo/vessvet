const fs = require('node:fs');
const {chromium} = require('playwright-core');
const url = 'https://2gis.ru/omsk/firm/282003258904614/tab/reviews';
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({locale:'ru-RU'});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.getByText('Сначала подтверждённые',{exact:true}).first().waitFor({timeout:30000});
    await page.getByText('Сначала подтверждённые',{exact:true}).first().click();
    await page.getByText('Сначала новые',{exact:true}).first().click();
    await page.getByRole('button',{name:/Полезно/}).first().waitFor();
    await page.waitForLoadState('networkidle',{timeout:8000}).catch(()=>{});
    const pageText = await page.locator('body').innerText();
    if (!pageText.includes('Весь свет') || !pageText.includes('Сначала новые')) throw Error('Wrong page');
    const count = Number(pageText.match(/(\d+)\s+отзывов\b/u)?.[1] || pageText.match(/(\d+)\s+отзывов/u)?.[1]);
    const rating = Number(pageText.match(/(\d[.,]\d)\s+\d+\s+оцен/)?.[1]?.replace(',','.'));
    const items = await page.getByRole('button',{name:/Полезно/}).evaluateAll(buttons => buttons.slice(0,12).map(button=>{
      for(let el=button.parentElement;el;el=el.parentElement){
        const lines=el.innerText.split(/\n+/).map(s=>s.trim()).filter(Boolean);
        const i=lines.findIndex(s=>/^\d+ отзыва?$|^\d+ отзывов$/.test(s));
        if(i<1)continue;
        if(el.innerText.split('Полезно').length>2)return null;
        const text=lines.slice(i+1).join('\n').split(/Читать целиком|Полезно|Отзыв подтверждён|\d+ посещени/)[0].trim();
        if(text.length && !text.endsWith('…'))return {author:lines[i-1],text};
        return null;
      }
    }).filter(Boolean));
    if(!(count>0 && rating>0 && rating<=5 && items.length>=2))throw Error('Incomplete data');
    console.log({count,rating,received:items.length});
    fs.writeFileSync('reviews.json',JSON.stringify({source:url,count,rating,items},null,2));
  } finally {await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
