import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync} from 'node:fs';
import {calculateReceptors} from '../../src/receptor-model.mjs';
import {formatIndex} from '../../src/feedback-model.mjs';
const lessons=[1,2].flatMap(n=>JSON.parse(readFileSync(new URL('../../content/chapter-'+n+'.json',import.meta.url),'utf8')).lessons);
const route=l=>'lessons/'+l.id+'/';
const explorerIds=new Set(['receptors-and-target-cells','adaptation-and-recovery']);

test('all published lessons have a direct prerequisite, prediction, fixed worked comparison and independent check',async({page})=>{
  for(const l of lessons){
    await page.goto(route(l));
    const worked=page.locator('#investigation [data-worked-case]');
    await expect(worked).toBeVisible();
    await expect(worked).toHaveAttribute('data-worked-case',l.id);
    await expect(page.locator('#investigation input,#investigation select,#investigation [data-receptor-lab],#investigation [data-feedback-lab]')).toHaveCount(0);
    const order=await page.evaluate(()=>{
      const ids=['prediction','investigation','interpretation','check','mark-read','evidence'];
      return ids.every((id,i)=>i===0 || Boolean(document.getElementById(ids[i-1]).compareDocumentPosition(document.getElementById(id))&Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toBeTruthy();
    for(const section of l.sections){
      const heading=page.getByRole('heading',{name:section.heading,exact:true});
      await expect(heading).toBeVisible();
      expect(await heading.evaluate(e=>Boolean(e.compareDocumentPosition(document.getElementById('prediction'))&Node.DOCUMENT_POSITION_FOLLOWING))).toBeTruthy();
    }
    const optional=page.locator('.optional-exploration');
    await expect(optional).toHaveCount(explorerIds.has(l.id)?1:0);
    if(explorerIds.has(l.id)){
      expect(await optional.evaluate(e=>e.open)).toBeFalsy();
      expect(await optional.evaluate(e=>Boolean(document.querySelector('.takeaway').compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING))).toBeTruthy();
    }
  }
});

test('all fixed receptor case rows agree with model and saturation values remain visible together',async({page})=>{
  for(const l of lessons.slice(0,4)){
    await page.goto(route(l));
    const worked=page.locator('[data-worked-case]');
    for(const row of await worked.locator('[data-receptor-settings]').all()){
      const settings=JSON.parse(await row.getAttribute('data-receptor-settings'));
      const r=calculateReceptors(settings);
      if(await row.getAttribute('data-saturation-row')!==null){
        await expect(row.locator('td')).toHaveText([(r.A.occupiedFraction*100).toFixed(1)+'%',formatIndex(r.A.response)]);
      }else{
        await expect(row.locator('td')).toHaveText([String(settings.signal),settings.availabilityA+' / '+formatIndex(r.A.response),settings.availabilityB+' / '+formatIndex(r.B.response)]);
      }
    }
    if(l.id==='receptors-and-target-cells'){
      await expect(worked.locator('[data-saturation-row] th')).toHaveText(['0','4','16','20']);
      await expect(worked.locator('.worked-comparison')).toContainText('5.33');
      await expect(worked.locator('.worked-comparison')).toContainText('0.16');
    }
  }
});

test('canonical guide link and source detail links remain discoverable',async({page})=>{
  await page.goto('./');
  await expect(page.getByRole('link',{name:'Shared course and lab design guide'})).toHaveAttribute('href','https://github.com/snowch/course-and-lab-shared/blob/main/docs/course-design-guide.md');
  await page.goto('lessons/how-a-signal-reaches-a-cell/');
  const cite=page.locator('main a.citation').first();
  const target=await cite.getAttribute('href');
  await cite.click();
  const detail=page.locator(target);
  await expect(detail).toBeVisible();
  expect(await detail.evaluate(el=>el.open)).toBeTruthy();
  await expect(detail.locator('dl')).toBeVisible();
});

test('optional fictional settings restore, reset deliberately, and never alter fixed worked cases',async({page})=>{
  const pairs=[
    {id:'receptors-and-target-cells',host:'[data-receptor-lab]',selector:'[data-input=signal]',value:'20',reset:'[data-reset]',change:async field=>{await field.focus();await field.press('End');},default:'4'},
    {id:'adaptation-and-recovery',host:'[data-feedback-lab]',selector:'[data-feedback-input=strength]',value:'off',reset:'[data-feedback-reset]',change:async field=>{await field.selectOption('off');},default:'strong'},
  ];
  for(const c of pairs){
    await page.goto('lessons/'+c.id+'/');
    const original=await page.locator('[data-worked-case]').innerHTML();
    await page.locator('.optional-exploration > summary').click();
    const lab=page.locator(c.host);
    const field=lab.locator(c.selector);
    await c.change(field);
    await expect(field).toHaveValue(c.value);
    expect(await page.locator('[data-worked-case]').innerHTML()).toEqual(original);
    await page.reload();
    const details=page.locator('.optional-exploration');
    if(!(await details.evaluate(el=>el.open)))await details.locator(':scope > summary').click();
    await expect(page.locator(c.host).locator(c.selector)).toHaveValue(c.value);
    await page.locator(c.host).locator(c.reset).click();
    await expect(page.locator(c.host).locator(c.selector)).toHaveValue(c.default);
    expect(await page.locator('[data-worked-case]').innerHTML()).toEqual(original);
  }
});

for(const width of [320,390,820,1440]){
  test('fixed diagrams and cases are responsive and accessible at '+width,async({page})=>{
    await page.setViewportSize({width,height:width<=390?600:900});
    if(width===820)await page.emulateMedia({colorScheme:'dark'});
    for(const id of ['hormones-versus-neurotransmitters','why-one-signal-has-many-effects','negative-feedback']){
      await page.goto('lessons/'+id+'/');
      await expect(page.locator('[data-worked-case]')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(result.violations,JSON.stringify(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),null,2)).toEqual([]);
    }
  });
}
