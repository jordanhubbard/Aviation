// Private in-modal browser qualification; trial never activates the action.
export async function assertModalAction(action, viewport) {
  // Trial uses ordinary actionability and natural scrolling without sending.
  await action.click({ trial: true });
  const actionBox = await action.boundingBox();
  const clipped = await action.evaluate(element => {
    const box = element.getBoundingClientRect();
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), rect = parent.getBoundingClientRect();
      const left = rect.left + parent.clientLeft, top = rect.top + parent.clientTop;
      if (style.overflowX !== 'visible'
        && (box.left < left || box.right > left + parent.clientWidth)) return true;
      if (style.overflowY !== 'visible'
        && (box.top < top || box.bottom > top + parent.clientHeight)) return true;
    }
    return false;
  });
  if (clipped || !actionBox || actionBox.height < 44 || actionBox.width < 44 || actionBox.x < 0 || actionBox.y < 0
    || actionBox.x + actionBox.width > viewport.width
    || actionBox.y + actionBox.height > viewport.height) throw new Error('In-modal explanation action is clipped or undersized');
  return actionBox;
}
