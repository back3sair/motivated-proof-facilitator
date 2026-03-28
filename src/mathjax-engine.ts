/**
 * mathjax-engine.ts
 *
 * Uses MathJax v3 loaded via CDN (tex-svg.js) to render LaTeX → SVG.
 * The SVG output contains nested <g data-mml-node="kind"> elements that
 * mirror MathJax's internal parse tree — no custom parser needed!
 */

declare global {
  interface Window {
    MathJax: any
  }
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface NodeMapping {
  svgElement: Element
  kind: string
  latex: string
  depth: number
  children: NodeMapping[]
  parent: NodeMapping | null
}

// ── MathJax readiness ──────────────────────────────────────────────────────

let _ready = false
let _readyPromise: Promise<void> | null = null

export function waitForMathJax(): Promise<void> {
  if (_ready) return Promise.resolve()
  if (_readyPromise) return _readyPromise

  _readyPromise = new Promise((resolve) => {
    const check = () => {
      if (window.MathJax?.tex2svgPromise) {
        _ready = true
        resolve()
      } else {
        setTimeout(check, 100)
      }
    }
    check()
  })
  return _readyPromise
}

// ── Render ─────────────────────────────────────────────────────────────────

export async function renderLatex(latex: string): Promise<HTMLElement> {
  await waitForMathJax()
  const node = await window.MathJax.tex2svgPromise(latex, { display: true })
  return node as HTMLElement
}

// ── SVG DOM tree walking ───────────────────────────────────────────────────

export function buildNodeTree(svgRoot: Element): NodeMapping[] {
  const allMappings: NodeMapping[] = []

  function walk(el: Element, depth: number, parent: NodeMapping | null): NodeMapping | null {
    const kind = el.getAttribute('data-mml-node')

    if (kind) {
      const mapping: NodeMapping = {
        svgElement: el,
        kind,
        latex: '',
        depth,
        children: [],
        parent,
      }
      allMappings.push(mapping)

      for (let i = 0; i < el.children.length; i++) {
        const childMapping = walk(el.children[i], depth + 1, mapping)
        if (childMapping) {
          mapping.children.push(childMapping)
        }
      }

      mapping.latex = nodeToLatex(mapping)
      return mapping
    }

    for (let i = 0; i < el.children.length; i++) {
      const childMapping = walk(el.children[i], depth, parent)
      if (childMapping && parent) {
        parent.children.push(childMapping)
      }
    }
    return null
  }

  walk(svgRoot, 0, null)
  return allMappings
}

// ── LaTeX reconstruction from SVG DOM ──────────────────────────────────────

function nodeToLatex(mapping: NodeMapping): string {
  const { kind, children, svgElement } = mapping

  if (children.length === 0 || kind === 'mi' || kind === 'mn' || kind === 'mo') {
    const text = extractText(svgElement)
    if (kind === 'mo') return mapOperator(text)
    if (kind === 'mi') return mapIdentifier(text)
    if (kind === 'mn') return text
    if (kind === 'mtext') return `\\text{${text}}`
    return text
  }

  const cl = children.map((c) => c.latex)

  switch (kind) {
    case 'math': case 'semantics': case 'TeXAtom':
    case 'mpadded': case 'mstyle':
      return cl.join('')
    case 'mrow':
      return cl.join(' ')
    case 'mfrac':
      return `\\frac{${cl[0] ?? ''}}{${cl[1] ?? ''}}`
    case 'msup':
      return `{${cl[0] ?? ''}}^{${cl[1] ?? ''}}`
    case 'msub':
      return `{${cl[0] ?? ''}}_{${cl[1] ?? ''}}`
    case 'msubsup':
      return `{${cl[0] ?? ''}}_{${cl[1] ?? ''}}^{${cl[2] ?? ''}}`
    case 'msqrt':
      return `\\sqrt{${cl.join(' ')}}`
    case 'mroot':
      return `\\sqrt[${cl[1] ?? ''}]{${cl[0] ?? ''}}`
    case 'mover':
      return `\\overline{${cl[0] ?? ''}}`
    case 'munder':
      return `\\underline{${cl[0] ?? ''}}`
    case 'munderover':
      return `{${cl[0] ?? ''}}_{${cl[1] ?? ''}}^{${cl[2] ?? ''}}`
    case 'mspace':
      return '\\,'
    default:
      return cl.join(' ')
  }
}

function extractText(el: Element): string {
  // MathJax SVG uses <path data-c="hex"> (fontCache:'none') or <use data-c="hex"> (with cache)
  const glyphs = el.querySelectorAll('[data-c]')
  if (glyphs.length > 0) {
    return Array.from(glyphs)
      .map((g) => {
        const hex = g.getAttribute('data-c')
        return hex ? String.fromCodePoint(parseInt(hex, 16)) : ''
      })
      .join('')
  }
  const texts = el.querySelectorAll('text')
  if (texts.length > 0) {
    return Array.from(texts).map((t) => t.textContent ?? '').join('')
  }
  return el.textContent?.trim() ?? ''
}

const OPERATOR_MAP: Record<string, string> = {
  '\u2264': '\\leq', '\u2265': '\\geq', '\u2260': '\\neq',
  '\u00B1': '\\pm', '\u00D7': '\\times', '\u00F7': '\\div',
  '\u22C5': '\\cdot', '\u2208': '\\in', '\u2282': '\\subset',
  '\u222A': '\\cup', '\u2229': '\\cap', '\u2192': '\\to',
  '\u21D2': '\\Rightarrow', '\u221E': '\\infty', '\u2202': '\\partial',
  '\u2207': '\\nabla', '\u2211': '\\sum', '\u220F': '\\prod', '\u222B': '\\int',
}
function mapOperator(t: string) { return OPERATOR_MAP[t] ?? t }

const IDENTIFIER_MAP: Record<string, string> = {
  '\u03B1': '\\alpha', '\u03B2': '\\beta', '\u03B3': '\\gamma',
  '\u03B4': '\\delta', '\u03B5': '\\epsilon', '\u03B8': '\\theta',
  '\u03BB': '\\lambda', '\u03BC': '\\mu', '\u03C0': '\\pi',
  '\u03C3': '\\sigma', '\u03C6': '\\phi', '\u03C8': '\\psi', '\u03C9': '\\omega',
}
function mapIdentifier(t: string) { return IDENTIFIER_MAP[t] ?? t }
