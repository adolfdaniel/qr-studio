import { useLayoutEffect, useState, type RefObject } from 'react'

/** Room left above and below the panel. */
const GAP = 16

/** Whether everything in a panel fits in the window at once. */
export function useFitsWindow(panel: RefObject<HTMLElement | null>): boolean {
  const [fits, setFits] = useState(true)

  useLayoutEffect(() => {
    const children = [...panel.current!.children] as HTMLElement[]
    // The panel itself can be stretched, so add up what is in it.
    const measure = () => setFits(children.reduce((sum, child) => sum + child.offsetHeight, GAP) <= window.innerHeight)
    const observer = new ResizeObserver(measure)
    for (const child of children) observer.observe(child)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [panel])

  return fits
}
