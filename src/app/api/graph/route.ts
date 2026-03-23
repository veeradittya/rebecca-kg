import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  const { searchParams } = new URL(request.url);
  const eventId = searchParams.get('event_id');

  let nodesQuery = supabase.from('kg_nodes').select('*');
  let edgesQuery = supabase.from('kg_edges').select('*');

  if (eventId) {
    nodesQuery = nodesQuery.contains('event_ids', [eventId]);
    edgesQuery = edgesQuery.contains('event_ids', [eventId]);
  }

  const [nodesResult, edgesResult] = await Promise.all([
    nodesQuery.order('mention_count', { ascending: false }),
    edgesQuery,
  ]);

  if (nodesResult.error) {
    return NextResponse.json({ error: nodesResult.error.message }, { status: 500 });
  }
  if (edgesResult.error) {
    return NextResponse.json({ error: edgesResult.error.message }, { status: 500 });
  }

  // Deduplicate edges: merge same source→target pairs, sum weights
  const rawEdges = edgesResult.data ?? [];
  const edgeMap = new Map<string, typeof rawEdges[0]>();
  for (const e of rawEdges) {
    const key = `${e.source_id}-${e.target_id}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.weight = (existing.weight || 1) + (e.weight || 1);
      // Keep the longer/richer relationship label
      if (e.relationship && (!existing.relationship || e.relationship.length > existing.relationship.length)) {
        existing.relationship = e.relationship;
      }
    } else {
      edgeMap.set(key, { ...e });
    }
  }

  return NextResponse.json({
    nodes: nodesResult.data ?? [],
    edges: Array.from(edgeMap.values()),
  });
}
