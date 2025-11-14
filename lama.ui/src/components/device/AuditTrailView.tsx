import { useState, useEffect } from 'react';
import { HorizontalTreeView, TreeNode } from '../ui/horizontal-tree';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import type { AuditPlan } from '@lama/core/plans/AuditPlan.js';
import type { JournalPlan } from '@lama/core/plans/JournalPlan.js';

export interface AuditTrailViewProps {
  /** Audit plan for accessing attestations */
  audit?: AuditPlan;
  /** Journal plan for accessing conversation history */
  journal?: JournalPlan;
  /** Message hash to show audit trail for */
  messageHash?: string;
  /** Topic ID to show audit trail for */
  topicId?: string;
  /** Conversation ID for journal entries */
  conversationId?: string;
  className?: string;
  onNodeClick?: (node: TreeNode<AuditTreeNode>) => void;
}

export interface AuditTreeNode {
  id: string;
  type: 'root' | 'attestation' | 'auditor' | 'signature' | 'journal-entry' | 'llm-call' | 'property';
  messageHash?: string;
  topicId?: string;
  conversationId?: string;
  auditorId?: string;
  auditorName?: string;
  trustLevel?: number;
  timestamp?: number;
  attestedAt?: number;
  signature?: string;
  // Journal-specific
  callId?: string;
  modelId?: string;
  prompt?: string;
  response?: string;
  property?: string;
  value?: string;
  // Status
  status?: 'complete' | 'partial' | 'pending' | 'failed';
  reason?: string;
}


function getTrustBadgeVariant(level: number | undefined): 'default' | 'secondary' | 'destructive' {
  if (level === undefined) return 'secondary';
  if (level >= 2) return 'default';
  return 'secondary';
}

function renderAuditNode(node: TreeNode<AuditTreeNode>, _level: number) {
  const data = node.data;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {data.type === 'root' && (
          <>
            <span className="font-semibold text-sm">
              {data.conversationId ? 'Journal Audit Trail' : 'Message Audit Trail'}
            </span>
            {data.messageHash && (
              <span className="text-xs text-muted-foreground font-mono">
                {data.messageHash.substring(0, 8)}...
              </span>
            )}
            {data.conversationId && (
              <span className="text-xs text-muted-foreground">
                {data.conversationId}
              </span>
            )}
          </>
        )}

        {data.type === 'attestation' && (
          <>
            <span className="text-sm">Attestation</span>
            {data.status && (
              <Badge variant={data.status === 'complete' ? 'default' : 'secondary'}>
                {data.status}
              </Badge>
            )}
          </>
        )}

        {data.type === 'auditor' && (
          <>
            <span className="text-sm">Auditor:</span>
            <span className="text-xs font-medium">
              {data.auditorName || 'Unknown'}
            </span>
            {data.trustLevel !== undefined && (
              <Badge variant={getTrustBadgeVariant(data.trustLevel)}>
                Trust: {data.trustLevel}
              </Badge>
            )}
          </>
        )}

        {data.type === 'signature' && (
          <>
            <span className="text-sm">Signature:</span>
            <span className="text-xs font-mono">
              {data.signature?.substring(0, 12)}...
            </span>
          </>
        )}

        {data.type === 'llm-call' && (
          <>
            <span className="text-sm">LLM Call:</span>
            <span className="text-xs font-medium">{data.modelId}</span>
          </>
        )}

        {data.type === 'journal-entry' && (
          <>
            <span className="text-sm">Entry:</span>
            <span className="text-xs">{data.callId?.substring(0, 12)}...</span>
          </>
        )}

        {data.type === 'property' && (
          <>
            <span className="text-sm font-medium">{data.property}:</span>
            <span className="text-xs">{data.value?.substring(0, 20)}...</span>
          </>
        )}
      </div>

      {data.reason && (
        <p className="text-xs text-muted-foreground max-w-[250px]">
          {data.reason}
        </p>
      )}

      {data.prompt && (
        <p className="text-xs text-muted-foreground max-w-[250px] truncate">
          {data.prompt}
        </p>
      )}

      {data.timestamp && (
        <span className="text-xs text-muted-foreground">
          {new Date(data.timestamp).toLocaleString()}
        </span>
      )}
    </div>
  );
}

export function AuditTrailView({
  audit,
  journal,
  messageHash,
  topicId,
  conversationId,
  className,
  onNodeClick,
}: AuditTrailViewProps) {
  const [treeNodes, setTreeNodes] = useState<TreeNode<AuditTreeNode>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadAuditTrail() {
      try {
        setLoading(true);
        setError(null);

        const children: TreeNode<AuditTreeNode>[] = [];

        // Load message attestations if messageHash provided
        if (messageHash && audit) {
          const [attestationsResponse, statusResponse] = await Promise.all([
            audit.getAttestations({ messageHash }),
            audit.getAttestationStatus({ messageHash }),
          ]);

          if (attestationsResponse.success && attestationsResponse.attestations.length > 0) {
            const attestationChildren: TreeNode<AuditTreeNode>[] =
              attestationsResponse.attestations.map((attestation, index) => {
                const auditorChildren: TreeNode<AuditTreeNode>[] = [];

                if (attestation.signature) {
                  auditorChildren.push({
                    id: `signature-${index}`,
                    data: {
                      id: `signature-${index}`,
                      type: 'signature',
                      signature: attestation.signature,
                    },
                  });
                }

                return {
                  id: `auditor-${index}`,
                  data: {
                    id: `auditor-${index}`,
                    type: 'auditor',
                    auditorId: attestation.auditorId,
                    auditorName: attestation.auditorName,
                    trustLevel: attestation.trustLevel || 1,
                    attestedAt: attestation.timestamp,
                    timestamp: attestation.timestamp,
                  },
                  children: auditorChildren.length > 0 ? auditorChildren : undefined,
                };
              });

            children.push({
              id: 'attestations',
              data: {
                id: 'attestations',
                type: 'attestation',
                status: statusResponse.status?.fullyAttested
                  ? 'complete'
                  : statusResponse.status?.partiallyAttested
                  ? 'partial'
                  : 'pending',
                reason: `${attestationsResponse.attestations.length} attestations`,
              },
              children: attestationChildren,
            });
          }
        }

        // Load topic attestations if topicId provided
        if (topicId && audit) {
          const attestationsResponse = await audit.getAttestations({ topicId });

          if (attestationsResponse.success && attestationsResponse.attestations.length > 0) {
            const topicAttestationChildren: TreeNode<AuditTreeNode>[] =
              attestationsResponse.attestations.map((attestation, index) => ({
                id: `topic-auditor-${index}`,
                data: {
                  id: `topic-auditor-${index}`,
                  type: 'auditor',
                  auditorId: attestation.auditorId,
                  auditorName: attestation.auditorName,
                  timestamp: attestation.timestamp,
                },
              }));

            children.push({
              id: 'topic-attestations',
              data: {
                id: 'topic-attestations',
                type: 'attestation',
                reason: `Topic: ${attestationsResponse.attestations.length} attestations`,
              },
              children: topicAttestationChildren,
            });
          }
        }

        // Load journal entries if conversationId provided
        if (conversationId && journal) {
          const history = await journal.getConversationHistory(conversationId);

          if (history.length > 0) {
            const journalChildren: TreeNode<AuditTreeNode>[] = history.map(
              (entry: any, index: number) => {
                const propertyChildren: TreeNode<AuditTreeNode>[] = [];

                // Add properties as children
                if (entry.properties) {
                  for (const [property, value] of Object.entries(entry.properties)) {
                    propertyChildren.push({
                      id: `property-${index}-${property}`,
                      data: {
                        id: `property-${index}-${property}`,
                        type: 'property',
                        property,
                        value: String(value),
                      },
                    });
                  }
                }

                return {
                  id: `journal-${index}`,
                  data: {
                    id: `journal-${index}`,
                    type: 'llm-call',
                    callId: entry.callId,
                    modelId: entry.modelId,
                    prompt: entry.prompt,
                    response: entry.response,
                    timestamp: entry.timestamp,
                  },
                  children: propertyChildren.length > 0 ? propertyChildren : undefined,
                };
              }
            );

            children.push({
              id: 'journal',
              data: {
                id: 'journal',
                type: 'journal-entry',
                reason: `${history.length} LLM calls`,
              },
              children: journalChildren,
            });
          }
        }

        // If no data loaded, show empty state
        if (children.length === 0) {
          children.push({
            id: 'empty',
            data: {
              id: 'empty',
              type: 'attestation',
              status: 'pending',
              reason: 'No audit data available',
            },
          });
        }

        const rootNode: TreeNode<AuditTreeNode> = {
          id: 'root',
          data: {
            id: 'root',
            type: 'root',
            messageHash,
            topicId,
            conversationId,
          },
          children,
        };

        setTreeNodes([rootNode]);
      } catch (err) {
        console.error('[AuditTrailView] Error loading audit trail:', err);
        setError(err instanceof Error ? err.message : 'Failed to load audit trail');
      } finally {
        setLoading(false);
      }
    }

    loadAuditTrail();
  }, [messageHash, topicId, conversationId, audit, journal]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-4 border-red-500">
        <p className="text-sm text-red-600">Error: {error}</p>
      </Card>
    );
  }

  return (
    <HorizontalTreeView
      nodes={treeNodes}
      renderNode={renderAuditNode}
      onNodeClick={onNodeClick}
      className={className}
      collapsible={true}
    />
  );
}

export default AuditTrailView;
