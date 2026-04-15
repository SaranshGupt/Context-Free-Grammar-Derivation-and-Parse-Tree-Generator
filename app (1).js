/* ════════════════════════════════════════════════════════════════════════
   CFG Derivation & Parse Tree Visualizer — app.js
   ════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── 1. GRAMMAR PARSER ───────────────────────────────────────────────── */

/**
 * Parse the grammar textarea text into a Map:
 *   nonterminal (string) → array of alternatives, each alternative = array of symbols
 *
 * Accepted format:
 *   S → aSb | ε
 *   S -> aSb | eps
 *   Multiple lines = multiple rules (same LHS can appear again and gets merged)
 *
 * Symbols:
 *   Uppercase letter (A-Z) alone or with uppercase = non-terminal
 *   Anything else = terminal
 *   ε / eps / epsilon / empty → epsilon production (empty array)
 */
function parseGrammar(text) {
  const rules = new Map(); // nonterminal → string[][]
  let startSymbol = null;

  const lines = text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//') && !l.startsWith('#'));

  for (const line of lines) {
    // Split on → or ->
    const sepMatch = line.match(/^(.+?)\s*(?:→|->)\s*(.+)$/);
    if (!sepMatch) continue;

    const lhs = sepMatch[1].trim();
    const rhsText = sepMatch[2].trim();

    if (!startSymbol) startSymbol = lhs;

    const alternatives = rhsText.split('|').map(alt => {
      const sym = alt.trim();
      // epsilon variants → empty array
      if (/^(ε|eps|epsilon|empty|∅)$/i.test(sym)) return [];
      // tokenise: each character is a symbol (or quoted multi-char terminal)
      return tokenise(sym);
    });

    if (!rules.has(lhs)) rules.set(lhs, []);
    rules.get(lhs).push(...alternatives);
  }

  return { rules, startSymbol };
}

/**
 * Tokenise a production RHS string into symbols.
 * Strategy: greedy left-to-right.
 *  - Sequences of uppercase letters that match known non-terminals → NT
 *  - Otherwise each character = separate symbol
 */
function tokenise(str) {
  // Simple single-char tokenisation (works for most CFG examples)
  // We'll split on whitespace if present, else char by char
  if (str.includes(' ')) {
    return str.split(/\s+/).filter(Boolean);
  }
  return [...str]; // char-by-char
}

/* ── 2. DERIVATION ENGINE ────────────────────────────────────────────── */

const MAX_DEPTH = 48;   // guard against infinite recursion
const MAX_DERIVATIONS = 8; // max number of distinct derivations to enumerate
const MAX_STEPS = 200;  // guard against very long derivations

/**
 * Attempt to derive `target` from `startSymbol` using the grammar.
 * Returns { steps, treeRoot } or null if not derivable.
 *
 * steps = array of { sentential, expandedIndex, rule }
 *   sentential = symbol[] — the full sentential form at this step
 *   expandedIndex = index of the NT expanded in this step
 *   rule = LHS → RHS description string
 *
 * treeRoot = ParseNode (tree)
 */
function derive(grammar, target, mode = 'leftmost') {
  const { rules, startSymbol } = grammar;
  if (!startSymbol) return null;

  // Normalise target: split into terminal chars (or handle epsilon)
  const targetSymbols = target === '' ? [] : [...target];

  // Build parse tree root
  _nodeId = 0;
  const root = makeNode(startSymbol, isNonTerminal(startSymbol, rules));

  const steps = [];

  // Start DFS/backtracking
  const success = deriveRecursive(
    [{ sym: startSymbol, node: root }],
    targetSymbols,
    rules,
    mode,
    steps,
    0
  );

  if (!success) return null;
  return { steps, treeRoot: root };
}

/**
 * Find ALL distinct derivations (up to MAX_DERIVATIONS) for the given target.
 * Returns an array of { steps, treeRoot } objects.
 */
function deriveAll(grammar, target, mode = 'leftmost') {
  const { rules, startSymbol } = grammar;
  if (!startSymbol) return [];

  const targetSymbols = target === '' ? [] : (target.includes(' ') ? target.split(/\s+/).filter(Boolean) : [...target]);
  const targetStr = targetSymbols.join('');
  const allResults = [];
  const MAX_CALLS = 50000;   // hard cap on total recursive expansions
  const MAX_DEPTH_ALL = 20;  // shallower depth limit for deriveAll vs main derive
  let callCount = 0;
  const deadline = Date.now() + 3000; // 3-second wall-clock cap

  function search(sentential, steps, depth) {
    callCount++;
    if (callCount > MAX_CALLS) return;
    if (allResults.length >= MAX_DERIVATIONS) return;
    if (Date.now() > deadline) return;
    if (depth > MAX_DEPTH_ALL || steps.length > MAX_STEPS) return;

    const allTerminal = sentential.every(({ sym }) => !isNonTerminal(sym, rules));
    if (allTerminal) {
      const produced = sentential.map(e => e.sym).filter(s => s !== 'ε').join('');
      if (produced === targetStr) {
        const clonedSteps = steps.map(s => ({ ...s, sentential: [...s.sentential] }));
        allResults.push({ steps: clonedSteps });
      }
      return;
    }

    let ntIndex;
    if (mode === 'leftmost') {
      ntIndex = sentential.findIndex(({ sym }) => isNonTerminal(sym, rules));
    } else {
      for (let i = sentential.length - 1; i >= 0; i--) {
        if (isNonTerminal(sentential[i].sym, rules)) { ntIndex = i; break; }
      }
    }
    if (ntIndex === undefined || ntIndex === -1) return;

    const { sym: nt } = sentential[ntIndex];
    const alts = rules.get(nt) || [];

    // Pruning: terminals before/after must match target prefix/suffix
    const terminalsBefore = sentential.slice(0, ntIndex).map(e => e.sym).filter(s => s !== 'ε').join('');
    const terminalsAfter = sentential.slice(ntIndex + 1).map(e => e.sym).filter(s => s !== 'ε').join('');
    if (mode === 'leftmost' && !targetStr.startsWith(terminalsBefore)) return;
    if (mode === 'rightmost' && !targetStr.endsWith(terminalsAfter)) return;

    // Extra pruning: sentential form cannot grow longer than target
    const currentLen = sentential.filter(e => !isNonTerminal(e.sym, rules)).length;
    if (currentLen > targetStr.length) return;

    for (const alt of alts) {
      if (allResults.length >= MAX_DERIVATIONS || callCount > MAX_CALLS || Date.now() > deadline) break;

      // Epsilon production: removes the NT from sentential form
      const childItems = alt.length === 0
        ? []
        : alt.map(s => ({ sym: s, node: makeNode(s, isNonTerminal(s, rules)) }));

      const newItems = [
        ...sentential.slice(0, ntIndex),
        ...childItems,
        ...sentential.slice(ntIndex + 1),
      ];

      const stepRule = `${nt} \u2192 ${alt.length === 0 ? '\u03b5' : alt.join('')}`;
      const stepSentential = alt.length === 0
        ? [...sentential.slice(0, ntIndex).map(e => e.sym), '\u03b5', ...sentential.slice(ntIndex + 1).map(e => e.sym)]
        : newItems.map(e => e.sym);

      steps.push({ sentential: stepSentential, expandedIndex: ntIndex, expandedCount: Math.max(alt.length, 1), rule: stepRule });
      search(newItems, steps, depth + 1);
      steps.pop();
    }
  }

  _nodeId = 0;
  const root = makeNode(startSymbol, isNonTerminal(startSymbol, rules));
  search([{ sym: startSymbol, node: root }], [], 0);
  return allResults;
}

/**
 * Serialize a derivation steps list to a canonical string for comparison.
 * Used for ambiguity detection.
 */
function stepsSignature(steps) {
  return steps.map(s => s.rule + ':' + s.expandedIndex).join('|');
}

/**
 * Check ambiguity: grammar is ambiguous for a string if there exist two
 * DISTINCT leftmost derivations OR two distinct rightmost derivations.
 * Returns { ambiguous: bool, reason: string }
 */
function checkAmbiguity(grammar, target) {
  const lhResults = deriveAll(grammar, target, 'leftmost');
  const rhResults = deriveAll(grammar, target, 'rightmost');

  const uniqueLH = new Set(lhResults.map(r => stepsSignature(r.steps)));
  const uniqueRH = new Set(rhResults.map(r => stepsSignature(r.steps)));

  if (uniqueLH.size > 1) {
    return {
      ambiguous: true,
      reason: `The grammar is <strong>ambiguous</strong> for this string — found ${uniqueLH.size} distinct leftmost derivations. A grammar is ambiguous when the same string has more than one leftmost (or rightmost) derivation, meaning the string can be parsed in multiple ways.`
    };
  }
  if (uniqueRH.size > 1) {
    return {
      ambiguous: true,
      reason: `The grammar is <strong>ambiguous</strong> for this string — found ${uniqueRH.size} distinct rightmost derivations. A grammar is ambiguous when the same string can be parsed in multiple structurally different ways.`
    };
  }
  if (lhResults.length === 0 && rhResults.length === 0) {
    return {
      ambiguous: null,
      reason: `⚠️ <strong>Inconclusive</strong> — the exhaustive search was cut short (grammar too complex or highly recursive). At least one derivation exists (shown above), but checking all possible parse trees exceeded safe limits. This grammar may or may not be ambiguous.`
    };
  }
  if (lhResults.length === 0 || rhResults.length === 0) {
    return {
      ambiguous: null,
      reason: `⚠️ <strong>Inconclusive</strong> — partial search results. The grammar may be ambiguous but the full enumeration was limited by search complexity.`
    };
  }
  return {
    ambiguous: false,
    reason: `The grammar appears <strong>unambiguous</strong> for this string — only one unique leftmost derivation and one unique rightmost derivation were found. Each non-terminal expands in exactly one way to produce this string.`
  };
}

/**
 * Recursive derivation.
 * `sentential` = array of { sym: string, node: ParseNode }
 * `target`     = string[] of remaining terminals expected
 * Returns true if derivation succeeded, false otherwise.
 */
function deriveRecursive(sentential, target, rules, mode, steps, depth) {
  if (depth > MAX_DEPTH || steps.length > MAX_STEPS) return false;

  // Check if sentential is all terminals / epsilons
  const allTerminal = sentential.every(({ sym }) => !isNonTerminal(sym, rules));
  if (allTerminal) {
    const produced = sentential.map(e => e.sym).join('').replace(/\s+/g, '');
    return produced === target.join('').replace(/\s+/g, '');
  }

  // Find NT index to expand
  let ntIndex;
  if (mode === 'leftmost') {
    ntIndex = sentential.findIndex(({ sym }) => isNonTerminal(sym, rules));
  } else {
    // rightmost
    for (let i = sentential.length - 1; i >= 0; i--) {
      if (isNonTerminal(sentential[i].sym, rules)) { ntIndex = i; break; }
    }
  }
  if (ntIndex === undefined || ntIndex === -1) return false;

  const { sym: nt, node: ntNode } = sentential[ntIndex];
  const alts = rules.get(nt) || [];

  // Pruning: for leftmost, check prefix; for rightmost, check suffix
  const targetStr = target.join('').replace(/\s+/g, '');
  if (mode === 'leftmost') {
    const prefixSyms = sentential.slice(0, ntIndex).map(e => e.sym);
    const prefixStr = prefixSyms.join('').replace(/\s+/g, '');
    if (!targetStr.startsWith(prefixStr)) return false;
  } else {
    const suffixSyms = sentential.slice(ntIndex + 1).map(e => e.sym);
    const suffixStr = suffixSyms.join('').replace(/\s+/g, '');
    if (!targetStr.endsWith(suffixStr)) return false;
  }

  for (const alt of alts) {
    // Build child nodes for this alternative
    const childNodes = alt.map(s => makeNode(s, isNonTerminal(s, rules)));

    if (alt.length === 0) {
      // Epsilon production
      const epsNode = makeNode('ε', false, true);
      ntNode.children = [epsNode];
    } else {
      ntNode.children = childNodes;
    }

    // Build new sentential form
    const newItems = [
      ...sentential.slice(0, ntIndex),
      ...childNodes.map((node, i) => ({ sym: alt[i], node })),
      ...sentential.slice(ntIndex + 1),
    ];

    // Record step
    const stepRule = `${nt} → ${alt.length === 0 ? 'ε' : alt.join('')}`;
    const stepSentential = newItems.map(e => e.sym);
    steps.push({
      sentential: stepSentential,
      expandedIndex: ntIndex,
      expandedCount: alt.length || 1, // how many symbols replaced the NT
      rule: stepRule,
    });

    // Store derivation info on the node for interactive display
    ntNode.derivedRule = stepRule;
    ntNode.stepIndex = steps.length;

    if (deriveRecursive(newItems, target, rules, mode, steps, depth + 1)) {
      return true;
    }

    // Backtrack
    steps.pop();
    ntNode.children = [];
  }

  return false;
}

function isNonTerminal(sym, rules) {
  return rules.has(sym);
}

/* ── 3. PARSE TREE NODES ─────────────────────────────────────────────── */

let _nodeId = 0;
function makeNode(sym, isNT, isEps = false) {
  return { id: _nodeId++, sym, isNT, isEps, children: [] };
}

/* ── 4. D3.JS TREE RENDERER ──────────────────────────────────────────── */

function renderTree(rootNode, containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';

  const width = container.clientWidth || 800;
  const height = container.clientHeight || 420;
  const nodeR = 22;

  const svg = d3.select(`#${containerId}`)
    .append('svg')
    .attr('width', width)
    .attr('height', height);

  const g = svg.append('g');

  // Zoom & pan
  const zoom = d3.zoom()
    .scaleExtent([0.2, 3])
    .on('zoom', e => g.attr('transform', e.transform));
  svg.call(zoom);

  // Build D3 hierarchy
  const hierarchy = d3.hierarchy(rootNode, d => d.children.length ? d.children : null);

  // Count leaves to determine horizontal space needed
  const leafCount = Math.max(hierarchy.leaves().length, 1);
  const hSpacing = Math.max(60, Math.min(100, (width - 60) / leafCount));

  const treeLayout = d3.tree()
    .nodeSize([hSpacing, 80]);

  treeLayout(hierarchy);

  // Centre view
  const nodes = hierarchy.descendants();
  const minX = d3.min(nodes, d => d.x);
  const maxX = d3.max(nodes, d => d.x);
  const minY = d3.min(nodes, d => d.y);
  const midX = (minX + maxX) / 2;
  const initTranslate = [width / 2 - midX, 50 - minY];
  g.attr('transform', `translate(${initTranslate})`);

  // Arrow marker definition
  svg.append('defs').append('marker')
    .attr('id', 'arrowhead')
    .attr('viewBox', '0 -5 10 10')
    .attr('refX', nodeR + 10)
    .attr('refY', 0)
    .attr('markerWidth', 6)
    .attr('markerHeight', 6)
    .attr('orient', 'auto')
    .append('path')
    .attr('d', 'M0,-5L10,0L0,5')
    .attr('fill', 'var(--link-color, #6c8ebf)');

  // Links (straight arrows)
  g.selectAll('.link')
    .data(hierarchy.links())
    .join('line')
    .attr('class', 'link')
    .attr('x1', d => d.source.x)
    .attr('y1', d => d.source.y)
    .attr('x2', d => d.target.x)
    .attr('y2', d => d.target.y)
    .attr('marker-end', 'url(#arrowhead)');

  // Nodes
  const node = g.selectAll('.node')
    .data(nodes)
    .join('g')
    .attr('class', d => {
      if (d.data.isEps) return 'node eps';
      if (d.data.isNT) return 'node nt';
      return 'node t';
    })
    .attr('transform', d => `translate(${d.x},${d.y})`)
    .style('cursor', 'pointer')
    .on('mouseover', (event, d) => showTooltip(event, d.data))
    .on('mousemove', moveTooltip)
    .on('mouseout', hideTooltip)
    .on('click', (event, d) => highlightSubtree(d, nodes, g));

  node.append('circle').attr('r', nodeR);
  node.append('text').text(d => d.data.sym);

  // Fit initial view
  const bbox = { minX, maxX, minY, maxY: d3.max(nodes, d => d.y) };
  const treeW = bbox.maxX - bbox.minX + nodeR * 4;
  const treeH = bbox.maxY - bbox.minY + nodeR * 4;
  const scale = Math.min(1, Math.min((width - 40) / treeW, (height - 40) / treeH));
  const tx = width / 2 - midX * scale;
  const ty = 30 - bbox.minY * scale;
  svg.call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
}

function highlightSubtree(clickedNode, allNodes, g) {
  const infoEl = document.getElementById('node-derivation-info');

  if (clickedNode._highlighted) {
    // Reset all
    g.selectAll('.node circle, .node text, .link').attr('opacity', 1);
    allNodes.forEach(n => n._highlighted = false);
    if (infoEl) infoEl.innerHTML = 'Click a node to see its derivation rule here.';
  } else {
    // Collect all descendant ids
    const subtreeIds = new Set();
    function collect(n) {
      subtreeIds.add(n.data.id);
      if (n.children) n.children.forEach(collect);
    }
    collect(clickedNode);

    g.selectAll('.node circle')
      .attr('opacity', d => subtreeIds.has(d.data.id) ? 1 : 0.25);
    g.selectAll('.node text')
      .attr('opacity', d => subtreeIds.has(d.data.id) ? 1 : 0.25);
    g.selectAll('.link')
      .attr('opacity', d => subtreeIds.has(d.target.data.id) ? 1 : 0.15);

    allNodes.forEach(n => n._highlighted = false);
    clickedNode._highlighted = true;

    if (infoEl) {
      if (clickedNode.data.derivedRule) {
        infoEl.innerHTML = `Node <strong>${clickedNode.data.sym}</strong> expanded by: <code style="color:var(--accent-teal); background:rgba(0,0,0,0.2); padding:2px 6px; border-radius:4px;">${clickedNode.data.derivedRule}</code> (Step ${clickedNode.data.stepIndex})`;
      } else if (clickedNode.data.isNT) {
        infoEl.innerHTML = `Node <strong>${clickedNode.data.sym}</strong> is an unexpanded non-terminal.`;
      } else if (clickedNode.data.isEps) {
        infoEl.innerHTML = `Node <strong>${clickedNode.data.sym}</strong> is an epsilon (empty) node.`;
      } else {
        infoEl.innerHTML = `Node <strong>${clickedNode.data.sym}</strong> is a terminal.`;
      }
    }
  }
}

/* ── 5. TOOLTIP ──────────────────────────────────────────────────────── */

const tooltip = document.getElementById('tooltip');

function showTooltip(event, data) {
  const typeStr = data.isEps ? 'Epsilon (empty)' : data.isNT ? 'Non-terminal' : 'Terminal';
  tooltip.innerHTML = `<strong>${data.sym}</strong><br><span style="color:#9ca3c8;font-size:0.75rem">${typeStr}</span>`;
  tooltip.classList.add('visible');
  moveTooltip(event);
}
function moveTooltip(event) {
  tooltip.style.left = (event.clientX + 14) + 'px';
  tooltip.style.top = (event.clientY - 10) + 'px';
}
function hideTooltip() { tooltip.classList.remove('visible'); }

/* ── 6. DERIVATION STEPS RENDERER ────────────────────────────────────── */

function renderSteps(steps, firstSentential, grammar) {
  const container = document.getElementById('steps-container');
  container.innerHTML = '';

  const rules = grammar.rules;

  // Step 0: start symbol
  const allSteps = [{ sentential: [grammar.startSymbol], expandedIndex: 0, rule: 'Start' }, ...steps];

  allSteps.forEach((step, i) => {
    const row = document.createElement('div');
    row.className = 'step-item';
    row.style.animationDelay = `${i * 40}ms`;

    const numEl = document.createElement('span');
    numEl.className = 'step-num';
    numEl.textContent = i === 0 ? '0' : i;

    const sentEl = document.createElement('span');
    sentEl.className = 'step-sentinel';

    // Highlight the symbol that was expanded in the NEXT step
    const nextStep = steps[i]; // (since allSteps[0] is the extra start step, nextStep aligns)
    const expandedIdx = (i === 0) ? null : steps[i - 1]?.expandedIndex;

    step.sentential.forEach((sym, j) => {
      const span = document.createElement('span');
      // In the current row, highlight the symbol that was expanded to get here
      // In the next step row, mark what will be expanded
      const isActiveNT = (nextStep && j === nextStep.expandedIndex && isNonTerminal(sym, rules));
      if (isNonTerminal(sym, rules)) {
        span.className = isActiveNT ? 'active-nt' : 'nt';
      } else if (sym === 'ε') {
        span.className = 'eps';
      } else {
        span.className = 't';
      }
      span.textContent = sym;
      sentEl.appendChild(span);
    });

    const ruleEl = document.createElement('span');
    ruleEl.className = 'step-rule';
    ruleEl.textContent = i === 0 ? '' : steps[i - 1].rule;

    row.appendChild(numEl);
    row.appendChild(sentEl);
    row.appendChild(ruleEl);
    container.appendChild(row);
  });
}

/* ── 7. EXAMPLE GRAMMARS ─────────────────────────────────────────────── */

const EXAMPLES = {
  'Balanced ab': `S → aSb | ε`,
  'Arithmetic': `E → E + T | T\nT → T * F | F\nF → ( E ) | id`,
  'Palindrome': `S → a S a | b S b | a | b | ε`,
  'a^n b^n': `S → a S b | a b`,
  'Simple if-else': `S → if E then S else S | if E then S | a\nE → true | false`,
};

/* ── 7.5. GRAMMAR TRANSFORMATIONS ─────────────────────────────────────── */

function convertL2R(text) {
  let { rules, startSymbol } = parseGrammar(text);
  if (!startSymbol) return text;
  let newRulesText = [];

  for (let [nt, alts] of rules.entries()) {
    let leftRec = [];
    let nonLeftRec = [];

    for (let alt of alts) {
      if (alt.length > 0 && alt[0] === nt) {
        leftRec.push(alt.slice(1));
      } else {
        nonLeftRec.push(alt);
      }
    }

    if (leftRec.length > 0) {
      let prime = nt + "'";
      let newNtAlts = [];
      if (nonLeftRec.length === 0) newNtAlts.push([prime]);
      else {
        for (let beta of nonLeftRec) {
          if (beta.length === 0) newNtAlts.push([prime]);
          else newNtAlts.push([...beta, prime]);
        }
      }

      let primeAlts = [];
      for (let alpha of leftRec) {
        if (alpha.length === 0) primeAlts.push([prime]);
        else primeAlts.push([...alpha, prime]);
      }
      primeAlts.push(['ε']);

      newRulesText.push(`${nt} → ${newNtAlts.map(a => a.join(' ')).join(' | ')}`);
      newRulesText.push(`${prime} → ${primeAlts.map(a => a.join(' ')).join(' | ')}`);
    } else {
      let rhs = alts.map(alt => alt.length === 0 ? 'ε' : alt.join(' ')).join(' | ');
      newRulesText.push(`${nt} → ${rhs}`);
    }
  }

  return newRulesText.join('\n');
}

function convertR2L(text) {
  let { rules, startSymbol } = parseGrammar(text);
  if (!startSymbol) return text;
  let newRulesText = [];

  for (let [nt, alts] of rules.entries()) {
    let rightRec = [];
    let nonRightRec = [];

    for (let alt of alts) {
      if (alt.length > 0 && alt[alt.length - 1] === nt) {
        rightRec.push(alt.slice(0, alt.length - 1));
      } else {
        nonRightRec.push(alt);
      }
    }

    if (rightRec.length > 0) {
      let prime = nt + "'";
      let newNtAlts = [];
      if (nonRightRec.length === 0) newNtAlts.push([prime]);
      else {
        for (let beta of nonRightRec) {
          if (beta.length === 0) newNtAlts.push([prime]);
          else newNtAlts.push([prime, ...beta]);
        }
      }

      let primeAlts = [];
      for (let alpha of rightRec) {
        if (alpha.length === 0) primeAlts.push([prime]);
        else primeAlts.push([prime, ...alpha]);
      }
      primeAlts.push(['ε']);

      newRulesText.push(`${nt} → ${newNtAlts.map(a => a.join(' ')).join(' | ')}`);
      newRulesText.push(`${prime} → ${primeAlts.map(a => a.join(' ')).join(' | ')}`);
    } else {
      let rhs = alts.map(alt => alt.length === 0 ? 'ε' : alt.join(' ')).join(' | ');
      newRulesText.push(`${nt} → ${rhs}`);
    }
  }

  return newRulesText.join('\n');
}

/* ── 8. UI CONTROLLER ────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
  _nodeId = 0; // reset

  const grammarInput = document.getElementById('grammar-input');
  const stringInput = document.getElementById('string-input');
  const deriveBtn = document.getElementById('derive-btn');
  const statusArea = document.getElementById('status-area');
  const stepsContainer = document.getElementById('steps-container');
  const treeSvgContainer = document.getElementById('tree-svg-container');
  const allDerivsContainer = document.getElementById('all-derivations-container');
  const ambiguityBox = document.getElementById('ambiguity-box');

  const btnL2R = document.getElementById('btn-l2r');
  const btnR2L = document.getElementById('btn-r2l');

  if (btnL2R) btnL2R.addEventListener('click', () => {
    grammarInput.value = convertL2R(grammarInput.value);
  });
  if (btnR2L) btnR2L.addEventListener('click', () => {
    grammarInput.value = convertR2L(grammarInput.value);
  });

  // Load example chips
  const examplesRow = document.getElementById('examples-row');
  Object.keys(EXAMPLES).forEach(name => {
    const chip = document.createElement('button');
    chip.className = 'example-chip';
    chip.textContent = name;
    chip.addEventListener('click', () => loadExample(name));
    examplesRow.appendChild(chip);
  });

  // Default example
  loadExample('Balanced ab');

  function loadExample(name) {
    const ex = EXAMPLES[name];
    if (!ex) return;
    grammarInput.value = ex;

    // Set a sensible default string for the example
    const defaults = {
      'Balanced ab': 'aabb',
      'Arithmetic': 'id + id * id',
      'Palindrome': 'abba',
      'a^n b^n': 'aaabbb',
      'Simple if-else': 'if true then a else a',
    };
    if (defaults[name]) stringInput.value = defaults[name];
  }

  deriveBtn.addEventListener('click', runDerivation);

  // Also run on Enter in string input
  stringInput.addEventListener('keydown', e => { if (e.key === 'Enter') runDerivation(); });

  function getMode() {
    return document.querySelector('input[name="mode"]:checked')?.value || 'leftmost';
  }

  function showStatus(type, icon, msg) {
    statusArea.innerHTML = `
      <div class="status-box ${type}">
        <span class="status-icon">${icon}</span>
        <span>${msg}</span>
      </div>`;
  }

  function clearStatus() { statusArea.innerHTML = ''; }

  function runDerivation() {
    clearStatus();
    stepsContainer.innerHTML = '';
    treeSvgContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⏳</div>
        <p>Computing derivation…</p>
      </div>`;
    const infoEl = document.getElementById('node-derivation-info');
    if (infoEl) infoEl.innerHTML = 'Click a node to see its derivation rule here.';
    if (allDerivsContainer) allDerivsContainer.innerHTML = '';
    if (ambiguityBox) ambiguityBox.innerHTML = '';

    const grammarText = grammarInput.value.trim();
    const inputStr = stringInput.value; // DON'T trim — spaces may be significant
    const mode = getMode();

    if (!grammarText) {
      showStatus('error', '!', 'Please enter at least one grammar rule.');
      treeSvgContainer.innerHTML = '<div class="empty-state"><div class="empty-icon">&#9651;</div><p>Parse tree will appear here.</p></div>';
      return;
    }

    // Parse grammar
    let grammar;
    try {
      grammar = parseGrammar(grammarText);
    } catch (err) {
      showStatus('error', '!', `Grammar parse error: ${err.message}`);
      return;
    }

    if (!grammar.startSymbol) {
      showStatus('error', '!', 'Could not identify a start symbol. Check your grammar format.');
      return;
    }

    // Run derivation
    _nodeId = 0;
    const result = derive(grammar, inputStr, mode);

    if (!result) {
      stepsContainer.innerHTML = '';
      treeSvgContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">&#10007;</div>
          <p>String cannot be derived from this grammar.</p>
        </div>`;
      showStatus('error', '✗', `<strong>"${inputStr.length ? inputStr : 'ε'}"</strong> cannot be derived from this grammar using the ${mode} strategy.`);
      return;
    }

    showStatus('success', '✓', `Derived <strong>"${inputStr.length ? inputStr : 'ε'}"</strong> in ${result.steps.length} step${result.steps.length !== 1 ? 's' : ''} (${mode} derivation).`);

    // Render steps
    renderSteps(result.steps, grammar.startSymbol, grammar);

    // Render tree
    treeSvgContainer.innerHTML = '';
    requestAnimationFrame(() => {
      renderTree(result.treeRoot, 'tree-svg-container');
    });

    // ── All Derivations (LHD + RHD) ──────────────────────────────────────
    if (allDerivsContainer) {
      renderAllDerivations(grammar, inputStr);
    }

    // ── Ambiguity Check ───────────────────────────────────────────────────
    if (ambiguityBox) {
      const { ambiguous, reason } = checkAmbiguity(grammar, inputStr);
      const cls = ambiguous === true ? 'ambiguous' : ambiguous === false ? 'unambiguous' : 'inconclusive';
      const icon = ambiguous === true ? '⚠️' : ambiguous === false ? '✅' : '🔍';
      ambiguityBox.className = 'ambiguity-box ' + cls;
      ambiguityBox.innerHTML = `
        <span class="ambiguity-icon">${icon}</span>
        <span>${reason}</span>`;
    }
  }

  /* ── Render All LHD and RHD derivations ────────────────────────────── */
  function renderAllDerivations(grammar, inputStr) {
    allDerivsContainer.innerHTML = '';

    const modes = [{ key: 'leftmost', label: 'Leftmost Derivations (LHD)' },
    { key: 'rightmost', label: 'Rightmost Derivations (RHD)' }];

    for (const { key, label } of modes) {
      const results = deriveAll(grammar, inputStr, key);

      const section = document.createElement('div');
      section.className = 'all-deriv-section';

      const heading = document.createElement('div');
      heading.className = 'all-deriv-heading';
      const limitNote = results.length >= MAX_DERIVATIONS ? ' (limit reached)' : results.length === 0 ? ' (exhausted / search limited)' : '';
      heading.innerHTML = `<strong>${label}</strong> <span class="deriv-count">${results.length} found${limitNote}</span>`;
      section.appendChild(heading);

      if (results.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'all-deriv-empty';
        empty.textContent = 'No derivation found for this string.';
        section.appendChild(empty);
      } else {
        results.forEach((res, idx) => {
          const block = document.createElement('div');
          block.className = 'all-deriv-block';

          const title = document.createElement('div');
          title.className = 'all-deriv-title';
          title.textContent = `Derivation #${idx + 1}`;
          block.appendChild(title);

          // Build derivation text: S ⟹ ... ⟹ w
          const chain = document.createElement('div');
          chain.className = 'all-deriv-chain';

          const allSteps = [{ sentential: [grammar.startSymbol] }, ...res.steps];
          allSteps.forEach((step, si) => {
            const sentEl = document.createElement('span');
            sentEl.className = 'all-deriv-sent';
            step.sentential.forEach(sym => {
              const sp = document.createElement('span');
              sp.className = isNonTerminal(sym, grammar.rules) ? 'nt' : (sym === 'ε' ? 'eps' : 't');
              sp.textContent = sym;
              sentEl.appendChild(sp);
            });
            chain.appendChild(sentEl);
            if (si < allSteps.length - 1) {
              const arr = document.createElement('span');
              arr.className = 'deriv-arrow';
              arr.textContent = ' ⟹ ';
              chain.appendChild(arr);
            }
          });
          block.appendChild(chain);
          section.appendChild(block);
        });
      }

      allDerivsContainer.appendChild(section);
    }
  }
});
