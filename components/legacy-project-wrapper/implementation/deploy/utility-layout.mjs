// Private read-only browser geometry shared by consumer and packaged checks.
import assert from 'node:assert/strict';
export async function assertUtilityPlacement(page, contentSelector, { explanationAvailable = true } = {}) {
  const result = await page.evaluate(selector => {
    const toolbar = document.querySelectorAll('#aviation-utilities');
    if (toolbar.length !== 1) return { error: 'Expected one shared utility toolbar' };
    const bar = toolbar[0], host = document.getElementById('aviation-explanation');
    const explanation = host?.shadowRoot?.querySelector('.trigger');
    const feedback = document.getElementById('aviation-feedback-button');
    if (!explanation || !feedback || host.parentNode !== bar || feedback.parentNode !== bar)
      return { error: 'Shared tools must use their original common toolbar' };
    const box = element => { const r = element.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom }; };
    const visible = r => r.width > 0 && r.height > 0 && r.right > 0 && r.x < innerWidth && r.bottom > 0 && r.y < innerHeight;
    const intersects = (a,b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
    const tools = [explanation,feedback].map(element => {
      const rect = box(element); let covered = false;
      if (visible(rect)) {
        const x = (Math.max(0,rect.x) + Math.min(innerWidth,rect.right))/2;
        const y = (Math.max(0,rect.y) + Math.min(innerHeight,rect.bottom))/2;
        let hit = document.elementFromPoint(x,y);
        for (let depth=0; hit?.shadowRoot && depth<4; depth++) {
          const child = hit.shadowRoot.elementFromPoint(x,y); if (!child || child===hit) break; hit=child;
        }
        covered = !hit || (hit!==element && !element.contains(hit));
      }
      return { label:element.getAttribute('aria-label')||element.textContent,available:!element.hidden,position:getComputedStyle(element).position,box:rect,covered };
    });
    const content = [...document.querySelectorAll(selector)];
    if (content.length > 512) return { error: 'Qualification content selection exceeds bound' };
    const collisions=[];
    for (const element of content) {
      if (bar.contains(element) || element.contains(bar)) continue;
      const rect=box(element); if (!visible(rect)) continue;
      for (const tool of tools) if (visible(tool.box) && intersects(tool.box,rect))
        collisions.push({tool:tool.label,tag:element.tagName,box:rect});
      if (collisions.length > 32) break;
    }
    return { toolbar:box(bar),toolbarPosition:getComputedStyle(bar).position,role:bar.getAttribute('role'),label:bar.getAttribute('aria-label'),tools,contentMembers:content.length,collisions,viewport:{width:innerWidth,height:innerHeight},overflow:document.documentElement.scrollWidth>innerWidth };
  },contentSelector);
  assert(!result.error,result.error);assert.equal(result.role,'navigation');assert.equal(result.label,'Aviation tools');
  assert(!['fixed','absolute','sticky'].includes(result.toolbarPosition),'Toolbar must remain in normal flow');
  assert.equal(result.tools[0].available,explanationAvailable,'Explanation context availability differs');
  assert.equal(result.tools[1].available,true,'Feedback must remain available');
  for(const tool of result.tools){assert(!['fixed','absolute','sticky'].includes(tool.position));if(tool.available){assert(tool.box.height>=44&&tool.box.width>=44);assert(tool.box.x>=0&&tool.box.right<=result.viewport.width);assert.equal(tool.covered,false,'Shared tool is covered');}else{assert.equal(tool.box.width,0);assert.equal(tool.box.height,0);}}
  assert.equal(result.overflow,false,'Page content overflows the viewport');assert.deepEqual(result.collisions,[],'Shared tool overlaps readable application content');return result;
}
