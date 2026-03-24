import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const PAGE = 1000;

/** Paginate a Supabase query to get all rows beyond the default 1000 limit */
async function fetchAll(baseQuery: any): Promise<any[]> {
  const all: any[] = [];
  let page = 0;
  while (true) {
    const { data, error } = await baseQuery.range(page * PAGE, (page + 1) * PAGE - 1);
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break; // last page
    page++;
  }
  return all;
}

export async function GET(request: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  const { searchParams } = new URL(request.url);
  const eventId = searchParams.get('event_id');

  // Build base queries (without range — fetchAll handles pagination)
  const buildNodesQuery = (from: number, to: number) => {
    let q = supabase.from('kg_nodes').select('*').order('mention_count', { ascending: false }).range(from, to);
    if (eventId) q = q.contains('event_ids', [eventId]);
    return q;
  };

  const buildEdgesQuery = (from: number, to: number) => {
    let q = supabase.from('kg_edges').select('*').range(from, to);
    if (eventId) q = q.contains('event_ids', [eventId]);
    return q;
  };

  // Paginate both in parallel
  const [allNodes, allEdges] = await Promise.all([
    (async () => {
      const result: any[] = [];
      let page = 0;
      while (true) {
        const { data, error } = await buildNodesQuery(page * PAGE, (page + 1) * PAGE - 1);
        if (error || !data || data.length === 0) break;
        result.push(...data);
        if (data.length < PAGE) break;
        page++;
      }
      return result;
    })(),
    (async () => {
      const result: any[] = [];
      let page = 0;
      while (true) {
        const { data, error } = await buildEdgesQuery(page * PAGE, (page + 1) * PAGE - 1);
        if (error || !data || data.length === 0) break;
        result.push(...data);
        if (data.length < PAGE) break;
        page++;
      }
      return result;
    })(),
  ]);

  // Deduplicate edges: merge same source→target pairs, sum weights
  const edgeMap = new Map<string, (typeof allEdges)[0]>();
  for (const e of allEdges) {
    const key = `${e.source_id}-${e.target_id}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.weight = (existing.weight || 1) + (e.weight || 1);
      if (e.relationship && (!existing.relationship || e.relationship.length > existing.relationship.length)) {
        existing.relationship = e.relationship;
      }
    } else {
      edgeMap.set(key, { ...e });
    }
  }

  return NextResponse.json({
    nodes: allNodes,
    edges: Array.from(edgeMap.values()),
  });
}
