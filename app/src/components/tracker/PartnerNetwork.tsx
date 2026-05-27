import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../AuthGate';
import type { Tables } from '../../lib/database.types';

/*
  Port of the prototype's D3 force-directed partner network. Reads pillars,
  tracks, themes, partners, and network_links from Supabase, then runs the
  same simulation as the original :reference/digital_delivery_tracker.html.

  Editing is out of scope here (Step 5 introduces /admin/network). Drag to
  reposition is preserved because it is read-only interaction.
*/

type NodeType = 'pillar' | 'track' | 'theme' | 'partner';
type FilterValue = NodeType | 'all';

interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  type: NodeType;
  name: string;
  size: number;
  // partner-only fields
  status?: string | null;
  stage?: string | null;
  lead?: string | null;
  focus_areas?: string[] | null;
  note?: string | null;
  is_ta?: boolean;
}

interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  source: GraphNode;
  target: GraphNode;
}

interface NetData {
  nodes: GraphNode[];
  links: GraphLink[];
}

// Pillars/tracks/themes don't have a size column in the schema; defaults
// match the prototype. Digital Justice (th9) is the lone anchor theme bumped
// to 16 in the original data.
const DEFAULT_SIZES: Record<NodeType, number> = {
  pillar: 26,
  track: 22,
  theme: 14,
  partner: 24, // overridden by partners.size_weight when present
};

export function PartnerNetwork() {
  const { can } = useAuth();
  const isAdmin = can.editPartners();
  const svgRef = useRef<SVGSVGElement>(null);
  const controllerRef = useRef<GraphController | null>(null);
  const [data, setData] = useState<NetData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeNode, setActiveNode] = useState<GraphNode | null>(null);
  const [filter, setFilter] = useState<FilterValue>('all');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [pillarsR, tracksR, themesR, partnersR, linksR] = await Promise.all([
        supabase.from('pillars').select('*').order('id'),
        supabase.from('tracks').select('*').order('id'),
        supabase.from('themes').select('*').order('id'),
        supabase.from('partners').select('*').order('id'),
        supabase.from('network_links').select('*'),
      ]);
      if (cancelled) return;
      const firstErr =
        pillarsR.error ?? tracksR.error ?? themesR.error ?? partnersR.error ?? linksR.error;
      if (firstErr) {
        setError(firstErr.message);
        return;
      }

      const nodes: GraphNode[] = [
        ...(pillarsR.data ?? []).map<GraphNode>((p) => ({
          id: p.id,
          type: 'pillar',
          name: p.name,
          size: DEFAULT_SIZES.pillar,
        })),
        ...(tracksR.data ?? []).map<GraphNode>((t) => ({
          id: t.id,
          type: 'track',
          name: t.name,
          size: DEFAULT_SIZES.track,
        })),
        ...(themesR.data ?? []).map<GraphNode>((th) => ({
          id: th.id,
          type: 'theme',
          name: th.name,
          size: th.id === 'th9' ? 16 : DEFAULT_SIZES.theme,
        })),
        ...(partnersR.data ?? []).map<GraphNode>((pa) => ({
          id: pa.id,
          type: 'partner',
          name: pa.name,
          size: pa.size_weight ?? DEFAULT_SIZES.partner,
          status: pa.status,
          stage: pa.stage,
          lead: pa.lead,
          focus_areas: pa.focus_areas,
          note: pa.note,
          is_ta: pa.is_ta,
        })),
      ];

      const byId = new Map(nodes.map((n) => [n.id, n]));
      const links: GraphLink[] = [];
      for (const l of linksR.data ?? []) {
        const s = byId.get(l.source_id);
        const t = byId.get(l.target_id);
        if (s && t) links.push({ source: s, target: t });
      }

      setData({ nodes, links });
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!data || !svgRef.current) return;
    controllerRef.current = setupGraph(svgRef.current, data, {
      onNodeClick: (node) => setActiveNode(node),
      onBackgroundClick: () => setActiveNode(null),
    });
    return () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [data]);

  useEffect(() => {
    controllerRef.current?.applyFilter(filter);
  }, [filter]);

  useEffect(() => {
    controllerRef.current?.highlight(activeNode?.id ?? null);
  }, [activeNode]);

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load network: {error}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
      <div className="relative min-h-[480px] overflow-hidden rounded-lg border border-sidebar-2 bg-sidebar shadow-sm lg:min-h-[620px]">
        <FilterBar value={filter} onChange={setFilter} />
        {isAdmin && <ManageNetworkButton />}
        <svg
          ref={svgRef}
          id="network-svg"
          className="block h-[480px] w-full cursor-grab active:cursor-grabbing lg:h-[620px]"
        />
        <Legend />
      </div>
      <SidePanel node={activeNode} data={data} />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Filter bar + legend
// -----------------------------------------------------------------------------

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'partner', label: 'Partners' },
  { value: 'track', label: 'Tracks' },
  { value: 'theme', label: 'Themes' },
  { value: 'pillar', label: 'Workstreams' },
];

function ManageNetworkButton() {
  return (
    <a
      href="/admin/network"
      className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-sidebar-2/85 px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-sidebar-text shadow-md backdrop-blur transition-colors hover:bg-text hover:text-surface"
      title="Add, edit, or delete partners, themes, and links"
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        <path d="m15 5 4 4" />
      </svg>
      Manage network
    </a>
  );
}

function FilterBar({
  value,
  onChange,
}: {
  value: FilterValue;
  onChange: (v: FilterValue) => void;
}) {
  return (
    <div className="absolute left-4 top-4 z-10 flex flex-wrap gap-1 rounded-md border border-white/10 bg-sidebar-2/85 p-1 shadow-md backdrop-blur">
      {FILTERS.map((f) => (
        <button
          key={f.value}
          type="button"
          onClick={() => onChange(f.value)}
          className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
            value === f.value
              ? 'bg-text font-semibold text-surface'
              : 'text-sidebar-text-2 hover:bg-white/10 hover:text-sidebar-text'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <div className="absolute bottom-4 left-4 right-4 z-10 flex flex-wrap gap-x-4 gap-y-2 rounded-md border border-white/10 bg-sidebar-2/85 px-3.5 py-3 shadow-md backdrop-blur">
      <div className="flex items-center gap-3 mr-3">
        <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-sidebar-muted">
          Partner by category
        </p>
      </div>
      <LegendItem dotStyle={{ background: CATEGORY_COLOURS['AI']             }} label="AI" />
      <LegendItem dotStyle={{ background: CATEGORY_COLOURS['DPG']            }} label="DPG" />
      <LegendItem dotStyle={{ background: CATEGORY_COLOURS['DPI']            }} label="DPI" />
      <LegendItem dotStyle={{ background: CATEGORY_COLOURS['Youth and Jobs'] }} label="Youth & Jobs" />
      <LegendItem dotStyle={{ background: CATEGORY_COLOURS['Infrastructure'] }} label="Infrastructure" />
      <LegendItem dotStyle={{ background: '#8d97ac' }} label="Uncategorised" />
      <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-sidebar-muted">·</span>
      <LegendItem dotStyle={{ background: '#ffffff' }} label="Workstream" />
      <LegendItem dotStyle={{ background: '#38bdf8' }} label="Sub-track" />
      <LegendItem dotStyle={{ background: '#cbd5e1' }} label="Theme" />
    </div>
  );
}

function LegendItem({
  dotStyle,
  label,
}: {
  dotStyle: React.CSSProperties;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-sidebar-text-2">
      <span className="block h-2.5 w-2.5 rounded-full" style={dotStyle} />
      {label}
    </div>
  );
}

// Category palette, mirrored in the D3 colorFor() below.
const CATEGORY_COLOURS: Record<string, string> = {
  'AI':              '#a855f7', // violet
  'DPG':             '#10b981', // emerald
  'DPI':             '#38bdf8', // sky
  'Youth and Jobs':  '#f59e0b', // amber
  'Infrastructure':  '#ec4899', // pink
};

// -----------------------------------------------------------------------------
// Side panel
// -----------------------------------------------------------------------------

function SidePanel({ node, data }: { node: GraphNode | null; data: NetData | null }) {
  return (
    <div className="card max-h-[480px] overflow-y-auto p-5 lg:max-h-[620px]">
      {!node && <EmptyPanel />}
      {node?.type === 'partner' && <PartnerPanel node={node} />}
      {node && node.type !== 'partner' && data && <GenericPanel node={node} data={data} />}
    </div>
  );
}

function EmptyPanel() {
  return (
    <div className="text-[12.5px] leading-relaxed text-muted">
      <p className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-accent">
        ▸ Quick Read
      </p>
      <p className="text-text-2">
        This is a live map of every partner, every funding track, every focus area, and the
        four workstreams they connect to.
      </p>
      <ul className="mt-3 list-none p-0">
        <li className="border-t border-dashed border-border-soft py-1.5 text-[12px] before:mr-1 before:text-accent before:content-['→']">
          Click any node to inspect it
        </li>
        <li className="border-t border-dashed border-border-soft py-1.5 text-[12px] before:mr-1 before:text-accent before:content-['→']">
          Drag nodes to reposition
        </li>
        <li className="border-t border-dashed border-border-soft py-1.5 text-[12px] before:mr-1 before:text-accent before:content-['→']">
          Use the filter chips to focus
        </li>
        <li className="border-t border-dashed border-border-soft py-1.5 text-[12px] before:mr-1 before:text-accent before:content-['→']">
          Click empty space to reset
        </li>
      </ul>
    </div>
  );
}

function PartnerPanel({ node }: { node: GraphNode }) {
  const statusClass = node.is_ta
    ? 'text-status-done'
    : node.status === 'Active'
      ? 'text-status-on-track'
      : 'text-status-at-risk';
  const leadClass = node.lead === 'TBC' ? 'text-status-at-risk' : 'text-text';

  return (
    <div>
      <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
        Partner {node.is_ta ? '· TA' : ''}
      </p>
      <h3 className="mb-4 text-[22px] font-bold leading-tight tracking-[-0.015em] text-text">
        {node.name}
      </h3>
      <Row k="Status" v={node.status ?? '—'} vClass={statusClass} />
      <Row k="Stage" v={node.stage ?? '—'} />
      <Row k="Lead" v={node.lead ?? '—'} vClass={leadClass} />
      {node.focus_areas && node.focus_areas.length > 0 && (
        <div className="mt-4">
          <p className="mb-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
            Focus Areas
          </p>
          <div className="flex flex-wrap gap-1.5">
            {node.focus_areas.map((f) => (
              <span
                key={f}
                className="rounded-sm border border-border bg-surface-2 px-2 py-1 font-mono text-[10.5px] text-text-2"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      )}
      {node.note && (
        <p className="mt-4 border-l-2 border-accent bg-surface-2 px-3.5 py-3 text-[12.5px] leading-relaxed text-text-2">
          {node.note}
        </p>
      )}
    </div>
  );
}

function GenericPanel({ node, data }: { node: GraphNode; data: NetData }) {
  const typeLabel =
    node.type === 'pillar' ? 'Workstream' : node.type === 'track' ? 'Sub-Track' : 'Theme';

  const directPartners: GraphNode[] = [];
  for (const l of data.links) {
    if (l.source.id === node.id && l.target.type === 'partner') directPartners.push(l.target);
    if (l.target.id === node.id && l.source.type === 'partner') directPartners.push(l.source);
  }

  // For tracks: also collect indirect partners via theme intermediaries.
  const indirectPartners = new Set<string>();
  if (node.type === 'track') {
    for (const l of data.links) {
      const themeNode =
        l.source.id === node.id && l.target.type === 'theme'
          ? l.target
          : l.target.id === node.id && l.source.type === 'theme'
            ? l.source
            : null;
      if (!themeNode) continue;
      for (const l2 of data.links) {
        if (l2.source.id === themeNode.id && l2.target.type === 'partner') {
          indirectPartners.add(l2.target.name);
        }
        if (l2.target.id === themeNode.id && l2.source.type === 'partner') {
          indirectPartners.add(l2.source.name);
        }
      }
    }
  }

  return (
    <div>
      <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
        {typeLabel}
      </p>
      <h3 className="mb-4 text-[22px] font-bold leading-tight tracking-[-0.015em] text-text">
        {node.name}
      </h3>
      {directPartners.length > 0 && (
        <div className="mt-4">
          <p className="mb-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
            Direct Partner Links
          </p>
          <div className="flex flex-wrap gap-1.5">
            {directPartners.map((p) => (
              <span
                key={p.id}
                className="rounded-sm border border-border bg-surface-2 px-2 py-1 font-mono text-[10.5px] text-text-2"
              >
                {p.name}
              </span>
            ))}
          </div>
        </div>
      )}
      {indirectPartners.size > 0 && (
        <div className="mt-4">
          <p className="mb-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
            Via Connected Themes
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[...indirectPartners].map((name) => (
              <span
                key={name}
                className="rounded-sm border border-border bg-surface-2 px-2 py-1 font-mono text-[10.5px] text-text-2"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
      {directPartners.length === 0 && indirectPartners.size === 0 && (
        <p className="mt-4 border-l-2 border-accent bg-surface-2 px-3.5 py-3 text-[12.5px] leading-relaxed text-text-2">
          No direct partner engagement yet on this node. Open for development.
        </p>
      )}
    </div>
  );
}

function Row({ k, v, vClass }: { k: string; v: string; vClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-border-soft py-2.5 text-[12.5px]">
      <span className="shrink-0 pt-px font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
        {k}
      </span>
      <span className={`text-right leading-snug ${vClass ?? 'text-text'}`}>{v}</span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// D3 setup (imperative; React owns DOM outside the SVG)
// -----------------------------------------------------------------------------

interface GraphCallbacks {
  onNodeClick: (n: GraphNode) => void;
  onBackgroundClick: () => void;
}

interface GraphController {
  applyFilter: (filter: FilterValue) => void;
  highlight: (nodeId: string | null) => void;
  destroy: () => void;
}

// Node colour palette tuned for the dark navy canvas. Partners are
// coloured by their first focus_area (funding category); see partnerColor().
// Other node types use distinct shapes against the navy backdrop.
const CATEGORY_HEX: Record<string, string> = {
  'AI':              '#a855f7',
  'DPG':             '#10b981',
  'DPI':             '#38bdf8',
  'Youth and Jobs':  '#f59e0b',
  'Infrastructure':  '#ec4899',
};

function partnerColor(focusAreas: string[] | null | undefined): string {
  const first = (focusAreas ?? [])[0];
  return (first && CATEGORY_HEX[first]) || '#8d97ac'; // muted slate for uncategorised
}

function colorFor(n: GraphNode): string {
  if (n.type === 'partner') return partnerColor(n.focus_areas);
  if (n.type === 'pillar') return '#ffffff'; // pop on navy
  if (n.type === 'track') return '#38bdf8';
  return '#cbd5e1'; // theme: light slate
}
function strokeFor(n: GraphNode): string {
  if (n.type === 'partner') {
    const c = partnerColor(n.focus_areas);
    return c === '#8d97ac' ? '#475569' : c;
  }
  if (n.type === 'pillar') return '#ffffff';
  if (n.type === 'track') return '#0284c7';
  return '#94a3b8';
}
function labelColor(n: GraphNode): string {
  if (n.type === 'pillar') return '#1b2a4e';   // pillar bg is white -> dark text
  if (n.type === 'theme') return '#1c2434';    // theme bg is light slate -> dark text
  return '#ffffff';                             // partner & track -> white text
}

function partnerLabel(name: string): string {
  if (name === 'Gates Foundation') return 'GATES';
  if (name === 'Mastercard Foundation') return 'MASTERCARD';
  if (name === 'World Bank') return 'WORLD BANK';
  return name.toUpperCase();
}

function setupGraph(
  svgEl: SVGSVGElement,
  data: NetData,
  callbacks: GraphCallbacks,
): GraphController {
  const width = svgEl.clientWidth || 800;
  const height = svgEl.clientHeight || 620;

  const svg = d3.select(svgEl);
  svg.selectAll('*').remove();
  svg.attr('viewBox', `0 0 ${width} ${height}`).attr('preserveAspectRatio', 'xMidYMid meet');

  // Dotted grid background tuned for the dark navy canvas. The dots are
  // a slightly lighter navy that picks up the texture without competing
  // with the node colours.
  const defs = svg.append('defs');
  const pattern = defs
    .append('pattern')
    .attr('id', 'gridDots')
    .attr('width', 28)
    .attr('height', 28)
    .attr('patternUnits', 'userSpaceOnUse');
  pattern.append('circle').attr('cx', 1).attr('cy', 1).attr('r', 0.8).attr('fill', '#2c3a5f');
  svg.append('rect').attr('width', width).attr('height', height).attr('fill', 'url(#gridDots)');

  // Simulation parameters copied from the prototype.
  const simulation = d3
    .forceSimulation<GraphNode>(data.nodes)
    .force(
      'link',
      d3
        .forceLink<GraphNode, GraphLink>(data.links)
        .distance((d) => {
          if (d.source.type === 'partner') return 110;
          if (d.target.type === 'pillar') return 80;
          return 70;
        })
        .strength(0.65),
    )
    .force(
      'charge',
      d3.forceManyBody<GraphNode>().strength((d) => {
        if (d.type === 'partner') return -520;
        if (d.type === 'pillar') return -380;
        return -240;
      }),
    )
    .force('center', d3.forceCenter(width / 2, height / 2))
    .force('collide', d3.forceCollide<GraphNode>().radius((d) => d.size + 14))
    .force('x', d3.forceX(width / 2).strength(0.04))
    .force('y', d3.forceY(height / 2).strength(0.04));

  // Links: pale white-blue, low opacity. Reads on navy without shouting.
  const linkSel = svg
    .append('g')
    .attr('class', 'net-links')
    .selectAll<SVGLineElement, GraphLink>('line')
    .data(data.links)
    .join('line')
    .attr('class', 'net-link')
    .attr('stroke', '#5b6e93')
    .attr('stroke-width', 1)
    .attr('stroke-opacity', 0.45);

  // Nodes
  const nodeG = svg
    .append('g')
    .attr('class', 'net-nodes')
    .selectAll<SVGGElement, GraphNode>('g')
    .data(data.nodes)
    .join('g')
    .attr('class', (d) => `net-svg-node ${d.type}`)
    .style('cursor', 'pointer')
    .call(
      d3
        .drag<SVGGElement, GraphNode>()
        .on('start', (event, d) => {
          if (!event.active) simulation.alphaTarget(0.3).restart();
          d.fx = d.x;
          d.fy = d.y;
        })
        .on('drag', (event, d) => {
          d.fx = event.x;
          d.fy = event.y;
        })
        .on('end', (event, d) => {
          if (!event.active) simulation.alphaTarget(0);
          d.fx = null;
          d.fy = null;
        }),
    );

  nodeG
    .append('circle')
    .attr('r', (d) => d.size)
    .attr('fill', (d) => colorFor(d))
    .attr('stroke', (d) => strokeFor(d))
    .attr('stroke-width', 1.5)
    .attr('fill-opacity', (d) => (d.type === 'theme' ? 0.9 : 1));

  nodeG
    .append('text')
    .attr('text-anchor', 'middle')
    .attr('dy', (d) => {
      if (d.type === 'partner' || d.type === 'pillar' || d.type === 'track') return 4;
      return d.size + 14;
    })
    .attr('font-size', (d) => {
      if (d.type === 'partner') return 10.5;
      if (d.type === 'pillar') return 10.5;
      if (d.type === 'track') return 12;
      return 10.5;
    })
    .attr('font-family', 'Manrope, sans-serif')
    .attr('font-weight', (d) => (d.type === 'partner' || d.type === 'pillar' ? 700 : 500))
    .attr('fill', (d) => labelColor(d))
    .style('pointer-events', 'none')
    .style('user-select', 'none')
    .text((d) => (d.type === 'partner' ? partnerLabel(d.name) : d.name));

  // Constrain to viewport and tick.
  simulation.on('tick', () => {
    data.nodes.forEach((d) => {
      d.x = Math.max(d.size + 8, Math.min(width - d.size - 8, d.x ?? width / 2));
      d.y = Math.max(d.size + 8, Math.min(height - d.size - 8, d.y ?? height / 2));
    });
    linkSel
      .attr('x1', (d) => d.source.x ?? 0)
      .attr('y1', (d) => d.source.y ?? 0)
      .attr('x2', (d) => d.target.x ?? 0)
      .attr('y2', (d) => d.target.y ?? 0);
    nodeG.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
  });

  // Click handlers
  nodeG.on('click', (event, d) => {
    event.stopPropagation();
    callbacks.onNodeClick(d);
  });
  svg.on('click', () => callbacks.onBackgroundClick());

  // Filter and highlight
  function applyFilter(filter: FilterValue) {
    if (filter === 'all') {
      nodeG.style('opacity', 1);
      linkSel.style('opacity', 1);
      return;
    }
    nodeG.style('opacity', (d) => (d.type === filter ? 1 : 0.18));
    linkSel.style('opacity', (l) =>
      l.source.type === filter || l.target.type === filter ? 0.8 : 0.08,
    );
  }

  function highlight(nodeId: string | null) {
    if (!nodeId) {
      nodeG.style('opacity', 1);
      nodeG.classed('dim', false).classed('active', false);
      linkSel.classed('dim', false).classed('bright', false);
      nodeG.select('circle').attr('stroke-width', 1.5).attr('filter', null);
      linkSel.attr('stroke', '#5b6e93').attr('stroke-opacity', 0.45);
      return;
    }
    const keep = new Set<string>([nodeId]);
    data.links.forEach((l) => {
      if (l.source.id === nodeId) keep.add(l.target.id);
      if (l.target.id === nodeId) keep.add(l.source.id);
    });
    nodeG.style('opacity', (d) => (keep.has(d.id) ? 1 : 0.18));
    nodeG
      .select('circle')
      .attr('stroke-width', (d: GraphNode) => (d.id === nodeId ? 2.5 : 1.5))
      .attr('filter', (d: GraphNode) =>
        d.id === nodeId ? 'drop-shadow(0 0 14px rgba(255, 255, 255, 0.45))' : null,
      );
    linkSel
      .attr('stroke', (l) =>
        l.source.id === nodeId || l.target.id === nodeId ? '#ffffff' : '#5b6e93',
      )
      .attr('stroke-opacity', (l) =>
        l.source.id === nodeId || l.target.id === nodeId ? 0.75 : 0.18,
      );
  }

  return {
    applyFilter,
    highlight,
    destroy: () => {
      simulation.stop();
      svg.selectAll('*').remove();
      svg.on('click', null);
    },
  };
}
