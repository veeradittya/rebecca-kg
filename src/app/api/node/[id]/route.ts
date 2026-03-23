import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const nodeId = parseInt(id, 10);

  if (isNaN(nodeId)) {
    return NextResponse.json({ error: 'Invalid node ID' }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  // Fetch the node
  const { data: node, error: nodeError } = await supabase
    .from('kg_nodes')
    .select('*')
    .eq('id', nodeId)
    .single();

  if (nodeError) {
    return NextResponse.json({ error: nodeError.message }, { status: 404 });
  }

  // Fetch all edges connected to this node
  const { data: edges, error: edgesError } = await supabase
    .from('kg_edges')
    .select('*')
    .or(`source_id.eq.${nodeId},target_id.eq.${nodeId}`);

  if (edgesError) {
    return NextResponse.json({ error: edgesError.message }, { status: 500 });
  }

  // Collect connected node IDs
  const connectedIds = new Set<number>();
  for (const edge of edges ?? []) {
    if (edge.source_id !== nodeId) connectedIds.add(edge.source_id);
    if (edge.target_id !== nodeId) connectedIds.add(edge.target_id);
  }

  let connectedNodes: unknown[] = [];
  if (connectedIds.size > 0) {
    const { data, error } = await supabase
      .from('kg_nodes')
      .select('*')
      .in('id', Array.from(connectedIds));

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    connectedNodes = data ?? [];
  }

  return NextResponse.json({
    node,
    edges: edges ?? [],
    connectedNodes,
  });
}
