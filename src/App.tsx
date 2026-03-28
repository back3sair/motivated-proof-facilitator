import { useCallback, useEffect, useRef, useState } from 'react'
import { waitForMathJax, renderLatex, buildNodeTree, type NodeMapping } from './mathjax-engine'

const EXAMPLES = [
  { label: 'Simple', latex: 'a + b = c' },
  { label: 'Fraction', latex: '\\frac{a+b}{c-d} = e' },
  { label: 'Power', latex: 'x^{2} + y^{2} = z^{2}' },
  { label: 'Nested', latex: '\\frac{x^{2} + 1}{\\sqrt{y + z}}' },
  { label: 'Sum', latex: '\\sum_{i=1}^{n} i^{2} = \\frac{n(n+1)(2n+1)}{6}' },
  { label: 'Integral', latex: '\\int_{a}^{b} f(x) \\, dx = F(b) - F(a)' },
  { label: 'Euler', latex: 'e^{i\\pi} + 1 = 0' },
  { label: 'Laplace', latex: '\\frac{\\partial^{2} u}{\\partial x^{2}} + \\frac{\\partial^{2} u}{\\partial y^{2}} = 0' },
]

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mjReady, setMjReady] = useState(false)
  const [latex, setLatex] = useState('a + b = c')
  const [mappings, setMappings] = useState<NodeMapping[]>([])
  const [selected, setSelected] = useState<NodeMapping | null>(null)
  const [hovered, setHovered] = useState<NodeMapping | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Wait for MathJax CDN to load
  useEffect(() => {
    waitForMathJax().then(() => setMjReady(true))
  }, [])

  // Render LaTeX when input changes or MathJax becomes ready
  useEffect(() => {
    if (!mjReady || !latex.trim() || !containerRef.current) return
    let cancelled = false

    ;(async () => {
      try {
        setError(null)
        const mjxNode = await renderLatex(latex)
        if (cancelled || !containerRef.current) return

        // Clear all previous content before appending new render
        while (containerRef.current.firstChild) {
          containerRef.current.removeChild(containerRef.current.firstChild)
        }
        containerRef.current.appendChild(mjxNode)

        // Hide the assistive MathML (accessibility duplicate)
        const assistive = containerRef.current.querySelector('mjx-assistive-mml')
        if (assistive) (assistive as HTMLElement).style.display = 'none'

        const svgEl = containerRef.current!.querySelector('svg')
        if (!svgEl) { console.warn('No SVG found'); return }

        svgEl.style.maxWidth = '100%'
        svgEl.style.height = 'auto'
        svgEl.setAttribute('overflow', 'visible')

        const newMappings = buildNodeTree(svgEl)
        setMappings(newMappings)
        setSelected(null)
        setHovered(null)
      } catch (err: any) {
        if (!cancelled) {
          console.error('Render error:', err)
          setError(String(err))
        }
      }
    })()

    return () => {
      cancelled = true
      if (containerRef.current) {
        while (containerRef.current.firstChild) {
          containerRef.current.removeChild(containerRef.current.firstChild)
        }
      }
    }
  }, [latex, mjReady])

  // Find smallest node at click point
  const findAtPoint = useCallback(
    (x: number, y: number): NodeMapping | null => {
      let best: NodeMapping | null = null
      let bestArea = Infinity
      for (const m of mappings) {
        const r = m.svgElement.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          const a = r.width * r.height
          if (a < bestArea) { bestArea = a; best = m }
        }
      }
      return best
    },
    [mappings],
  )

  // Draw highlights inside SVG (same coordinate space = no vertical misalignment)
  useEffect(() => {
    const svgEl = containerRef.current?.querySelector('svg')
    if (!svgEl) return
    svgEl.querySelectorAll('.expr-hl').forEach((el) => el.remove())

    const draw = (m: NodeMapping, color: string, opacity: number) => {
      const svgR = svgEl.getBoundingClientRect()
      const elR = m.svgElement.getBoundingClientRect()
      if (elR.width === 0 && elR.height === 0) return
      const vb = svgEl.viewBox.baseVal
      if (!vb || vb.width === 0 || vb.height === 0) return
      const sx = vb.width / svgR.width, sy = vb.height / svgR.height
      const padX = 15 * sx, padY = 18 * sy
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      rect.setAttribute('x', String(vb.x + (elR.left - svgR.left) * sx - padX))
      rect.setAttribute('y', String(vb.y + (elR.top - svgR.top) * sy - padY))
      rect.setAttribute('width', String(elR.width * sx + padX * 2))
      rect.setAttribute('height', String(elR.height * sy + padY * 2))
      rect.setAttribute('fill', color)
      rect.setAttribute('fill-opacity', String(opacity))
      rect.setAttribute('rx', String(60 * sx))
      rect.setAttribute('class', 'expr-hl')
      rect.setAttribute('pointer-events', 'none')
      svgEl.insertBefore(rect, svgEl.firstChild)
    }

    if (hovered && hovered !== selected) draw(hovered, '#4a90d9', 0.15)
    if (selected) draw(selected, '#4a90d9', 0.3)
  }, [selected, hovered])

  return (
    <div>
      <h1>🧮 LaTeX Sub-expression Selector</h1>

      <div className="input-section">
        <label htmlFor="latex-input">LaTeX Input:</label>
        <input
          id="latex-input"
          type="text"
          value={latex}
          onChange={(e) => setLatex(e.target.value)}
          placeholder="Enter LaTeX..."
        />
      </div>

      <div className="examples">
        {EXAMPLES.map((ex) => (
          <button key={ex.label} onClick={() => setLatex(ex.latex)}>
            {ex.label}
          </button>
        ))}
      </div>

      {!mjReady && (
        <div className="render-area">
          <span style={{ color: '#999' }}>⏳ Loading MathJax...</span>
        </div>
      )}
      {error && (
        <div className="render-area">
          <span style={{ color: 'red' }}>Error: {error}</span>
        </div>
      )}

      <div
        ref={containerRef}
        className="render-area"
        style={{ cursor: 'pointer', display: mjReady && !error ? 'flex' : 'none' }}
        onClick={(e) => {
          e.preventDefault()
          if (e.altKey && selected?.parent) {
            setSelected(selected.parent)
            return
          }
          const hit = findAtPoint(e.clientX, e.clientY)
          if (hit) setSelected(hit)
        }}
        onMouseMove={(e) => setHovered(findAtPoint(e.clientX, e.clientY))}
        onMouseLeave={() => setHovered(null)}
      />

      <div className="info-panel">
        <h3>Selection Info</h3>
        {selected ? (
          <>
            <div className="info-row">
              <span className="label">Selected LaTeX:</span>
              <span className="value">{selected.latex}</span>
            </div>
            <div className="info-row">
              <span className="label">Node Kind:</span>
              <span className="value">{selected.kind}</span>
            </div>
            <div className="info-row">
              <span className="label">Tree Depth:</span>
              <span className="value">{selected.depth}</span>
            </div>
          </>
        ) : (
          <p style={{ color: '#999', fontSize: '0.9rem' }}>
            Click on a part of the formula to select it
          </p>
        )}
      </div>

      <div className="hint">
        💡 <strong>Click</strong> to select the smallest sub-expression.{' '}
        <strong>Alt+Click</strong> (⌥+Click) to expand to parent expression.
      </div>
    </div>
  )
}
