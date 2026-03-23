import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  // Get events that have KG data by finding distinct event_ids from kg_nodes
  const { data: nodes, error: nodesError } = await supabase
    .from('kg_nodes')
    .select('event_ids');

  if (nodesError) {
    return NextResponse.json({ error: nodesError.message }, { status: 500 });
  }

  // Collect all unique event_ids
  const eventIdSet = new Set<string>();
  for (const node of nodes ?? []) {
    if (node.event_ids) {
      for (const eid of node.event_ids) {
        eventIdSet.add(eid);
      }
    }
  }

  const allIds = Array.from(eventIdSet);
  if (allIds.length === 0) {
    return NextResponse.json({ events: [], panagora: [] });
  }

  // Split into real DB event IDs vs synthetic Panagora cluster IDs
  const panagoraIds = allIds.filter(id => id.startsWith('panagora_'));
  const dbEventIds = allIds.filter(id => !id.startsWith('panagora_'));

  // Fetch real events from DB
  let dbEvents: any[] = [];
  if (dbEventIds.length > 0) {
    const { data, error } = await supabase
      .from('events')
      .select('id, title, volume_24hr, source, category, active, closed')
      .in('id', dbEventIds)
      .order('volume_24hr', { ascending: false });
    if (!error && data) dbEvents = data;
  }

  // Single Panagora entry if any panagora_ event_ids exist
  const panagoraEvents = panagoraIds.length > 0
    ? [{
        id: 'panagora_portfolio',
        title: 'Panagora',
        volume_24hr: null,
        source: 'panagora',
        category: 'panagora',
        active: true,
        closed: false,
      }]
    : [];

  return NextResponse.json({
    events: dbEvents,
    panagora: panagoraEvents,
  });
}
