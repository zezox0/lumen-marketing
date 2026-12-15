import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Position of the active item inside a list, so one marker can slide to it instead of
 * every item drawing its own. Put `ref` on the (position: relative) list, mark the active
 * item with data-active, and spread `style` on the marker.
 */
export function useSlider(deps, axis = 'x') {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return undefined;
    const measure = () => {
      const el = list.querySelector('[data-active="true"]');
      setBox(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  const style = !box ? { opacity: 0 }
    : axis === 'y' ? { transform: `translateY(${box.y}px)`, height: box.h }
    : { transform: `translateX(${box.x}px)`, width: box.w, left: 0 };
  return { ref, style };
}
