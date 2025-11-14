import { useState, useEffect } from 'react';
import { HorizontalTreeView, TreeNode } from '../ui/horizontal-tree';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import type { TrustPlan } from '@lama/core/plans/TrustPlan.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

export interface ChainOfTrustViewProps {
  /** Trust plan for accessing trust chain data */
  trust?: TrustPlan;
  personId: SHA256IdHash<Person>;
  className?: string;
  onNodeClick?: (node: TreeNode<TrustTreeNode>) => void;
}

export interface TrustTreeNode {
  id: string;
  type: 'root' | 'status' | 'evaluation' | 'device' | 'credential';
  personId?: SHA256IdHash<Person>;
  status?: string;
  trustLevel?: number;
  confidence?: number;
  reason?: string;
  deviceId?: string;
  publicKey?: string;
  timestamp?: number;
}

function getTrustColor(level: number | undefined): string {
  if (level === undefined) return 'bg-gray-500';
  if (level >= 0.8) return 'bg-green-500';
  if (level >= 0.6) return 'bg-yellow-500';
  if (level >= 0.4) return 'bg-orange-500';
  return 'bg-red-500';
}


function renderTrustNode(node: TreeNode<TrustTreeNode>, _level: number) {
  const data = node.data;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {data.type === 'root' && (
          <>
            <span className="font-semibold text-sm">Trust Chain</span>
            {data.personId && (
              <span className="text-xs text-muted-foreground font-mono">
                {data.personId.toString().substring(0, 8)}...
              </span>
            )}
          </>
        )}

        {data.type === 'status' && (
          <>
            <span className="text-sm">Status:</span>
            <Badge variant={data.status === 'trusted' ? 'default' : 'secondary'}>
              {data.status}
            </Badge>
          </>
        )}

        {data.type === 'evaluation' && (
          <>
            <div className="flex items-center gap-2">
              <span className="text-sm">Trust Level:</span>
              <div className="flex items-center gap-1">
                <div
                  className={`h-2 w-16 rounded-full ${getTrustColor(data.trustLevel)}`}
                  style={{ width: `${(data.trustLevel || 0) * 64}px` }}
                />
                <span className="text-xs font-medium">
                  {((data.trustLevel || 0) * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </>
        )}

        {data.type === 'device' && (
          <>
            <span className="text-sm">Device:</span>
            <span className="text-xs font-mono">
              {data.deviceId?.substring(0, 8)}...
            </span>
          </>
        )}

        {data.type === 'credential' && (
          <>
            <span className="text-sm">Public Key:</span>
            <span className="text-xs font-mono">
              {data.publicKey?.substring(0, 12)}...
            </span>
          </>
        )}
      </div>

      {data.reason && (
        <p className="text-xs text-muted-foreground max-w-[250px]">
          {data.reason}
        </p>
      )}

      {data.confidence !== undefined && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Confidence:</span>
          <span className="text-xs font-medium">
            {(data.confidence * 100).toFixed(0)}%
          </span>
        </div>
      )}

      {data.timestamp && (
        <span className="text-xs text-muted-foreground">
          {new Date(data.timestamp).toLocaleDateString()}
        </span>
      )}
    </div>
  );
}

export function ChainOfTrustView({
  trust,
  personId,
  className,
  onNodeClick,
}: ChainOfTrustViewProps) {
  const [treeNodes, setTreeNodes] = useState<TreeNode<TrustTreeNode>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadTrustChain() {
      try {
        setLoading(true);
        setError(null);

        // Check if trust plan is available (trust.core integration)
        if (!trust) {
          // Fallback: Show basic structure without trust data
          const rootNode: TreeNode<TrustTreeNode> = {
            id: 'root',
            data: {
              id: 'root',
              type: 'root',
              personId: personId,
            },
            children: [
              {
                id: 'status-unavailable',
                data: {
                  id: 'status-unavailable',
                  type: 'status',
                  status: 'unavailable',
                  reason: 'Trust system not initialized',
                },
              },
            ],
          };

          setTreeNodes([rootNode]);
          setLoading(false);
          return;
        }

        // Fetch trust data from TrustPlan
        const [statusResponse, evalResponse, devicesResponse, credentialsResponse] =
          await Promise.all([
            trust.getTrustStatus({ deviceId: personId }),
            trust.evaluateTrust({ personId }),
            trust.getTrustedDevices(),
            trust.getDeviceCredentials(),
          ]);

        // Build tree structure
        const children: TreeNode<TrustTreeNode>[] = [];

        // Add status node
        if (statusResponse.status) {
          children.push({
            id: 'status',
            data: {
              id: 'status',
              type: 'status',
              status: statusResponse.status,
            },
          });
        }

        // Add evaluation node with children
        if (evalResponse.evaluation) {
          const evalChildren: TreeNode<TrustTreeNode>[] = [];

          // Add reason as child
          if (evalResponse.evaluation.reason) {
            evalChildren.push({
              id: 'reason',
              data: {
                id: 'reason',
                type: 'evaluation',
                reason: evalResponse.evaluation.reason,
              },
            });
          }

          children.push({
            id: 'evaluation',
            data: {
              id: 'evaluation',
              type: 'evaluation',
              trustLevel: evalResponse.evaluation.level,
              confidence: evalResponse.evaluation.confidence,
            },
            children: evalChildren.length > 0 ? evalChildren : undefined,
          });
        }

        // Add devices
        if (devicesResponse.devices && devicesResponse.devices.length > 0) {
          const deviceChildren: TreeNode<TrustTreeNode>[] = devicesResponse.devices.map(
            (device, index) => ({
              id: `device-${index}`,
              data: {
                id: `device-${index}`,
                type: 'device',
                deviceId: device.deviceId,
                publicKey: device.publicKey,
                status: device.status,
                timestamp: (device as any).timestamp,
              },
            })
          );

          children.push({
            id: 'devices',
            data: {
              id: 'devices',
              type: 'root',
              reason: `${devicesResponse.devices.length} trusted devices`,
            },
            children: deviceChildren,
          });
        }

        // Add credentials
        if (credentialsResponse.credentials) {
          children.push({
            id: 'credentials',
            data: {
              id: 'credentials',
              type: 'credential',
              deviceId: credentialsResponse.credentials.deviceId,
              publicKey: credentialsResponse.credentials.publicKey,
            },
          });
        }

        const rootNode: TreeNode<TrustTreeNode> = {
          id: 'root',
          data: {
            id: 'root',
            type: 'root',
            personId: personId,
          },
          children,
        };

        setTreeNodes([rootNode]);
      } catch (err) {
        console.error('[ChainOfTrustView] Error loading trust chain:', err);
        setError(err instanceof Error ? err.message : 'Failed to load trust chain');
      } finally {
        setLoading(false);
      }
    }

    loadTrustChain();
  }, [personId, trust]);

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
      renderNode={renderTrustNode}
      onNodeClick={onNodeClick}
      className={className}
      collapsible={true}
    />
  );
}

export default ChainOfTrustView;
