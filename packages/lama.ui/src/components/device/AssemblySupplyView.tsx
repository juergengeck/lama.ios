/**
 * AssemblySupplyView Component
 *
 * Displays active Supply offerings in the information market.
 * Shows what you're sharing with the network, grouped by domain with trust indicators.
 *
 * This is a platform-agnostic component - consuming projects provide data via props.
 */

import React, { useMemo } from 'react';
import {
  Shield,
  Box,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import type { TrustLevel, Supply, VerifiableCredential } from '@refinio/one.knowledge';

/**
 * Assembly with Supply metadata
 */
export interface AssemblyWithSupply {
  id: string;
  storyRef: string;
  supply: Supply;
  created: number;
  matchScore?: number;
  status?: string;
}

/**
 * Props for AssemblySupplyView
 */
interface AssemblySupplyViewProps {
  /** Active assemblies with supply metadata */
  assemblies: AssemblyWithSupply[];

  /** Optional: Filter by domain */
  domainFilter?: string;

  /** Optional: Filter by trust level */
  trustFilter?: TrustLevel;

  /** Callback when user wants to edit supply */
  onEditSupply?: (assemblyId: string) => void;

  /** Callback when user wants to revoke supply */
  onRevokeSupply?: (assemblyId: string) => void;

  /** Callback to resolve keyword hash to term */
  resolveKeyword?: (hash: string) => Promise<string>;

  /** Callback to resolve subject hash to name */
  resolveSubject?: (hash: string) => Promise<string>;
}


/**
 * Credential badge component
 */
const CredentialBadge: React.FC<{ credential: VerifiableCredential }> = ({ credential }) => {
  const isExpired = credential.expires && credential.expires < Date.now();

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs ${
        isExpired
          ? 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300'
          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300'
      }`}
      title={`Issued by ${credential.issuer.substring(0, 8)}...`}
    >
      <Shield className="w-3 h-3" />
      {credential.type}
      {isExpired && ' (Expired)'}
    </span>
  );
};

/**
 * Supply card component
 */
const SupplyCard: React.FC<{
  assembly: AssemblyWithSupply;
  onEdit?: () => void;
  onRevoke?: () => void;
  resolveKeyword?: (hash: string) => Promise<string>;
  resolveSubject?: (hash: string) => Promise<string>;
}> = ({ assembly, onEdit, onRevoke, resolveKeyword, resolveSubject }) => {
  const { supply } = assembly;
  const [keywords, setKeywords] = React.useState<string[]>([]);
  const [subjects, setSubjects] = React.useState<string[]>([]);

  React.useEffect(() => {
    const loadData = async () => {
      if (resolveKeyword) {
        const resolvedKeywords = await Promise.all(
          supply.keywords.map((hash: string) => resolveKeyword(hash).catch(() => hash.substring(0, 8)))
        );
        setKeywords(resolvedKeywords);
      }

      if (resolveSubject) {
        const resolvedSubjects = await Promise.all(
          supply.subjects.map((hash: string) => resolveSubject(hash).catch(() => hash.substring(0, 8)))
        );
        setSubjects(resolvedSubjects);
      }
    };

    loadData();
  }, [supply, resolveKeyword, resolveSubject]);

  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:shadow-md transition-shadow">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Box className="w-5 h-5 text-gray-500 dark:text-gray-400" />
          <span className="font-medium text-sm">{supply.domain}</span>
        </div>
        <div className="flex items-center gap-2">
          {onEdit && (
            <button
              onClick={onEdit}
              className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Edit
            </button>
          )}
          {onRevoke && (
            <button
              onClick={onRevoke}
              className="text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
            >
              Revoke
            </button>
          )}
        </div>
      </div>

      {/* Subjects */}
      {subjects.length > 0 && (
        <div className="mb-2">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Subjects:</div>
          <div className="flex flex-wrap gap-1">
            {subjects.map((subject, idx) => (
              <span key={idx} className="inline-block px-2 py-1 text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">
                {subject}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Keywords */}
      {keywords.length > 0 && (
        <div className="mb-3">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Keywords:</div>
          <div className="flex flex-wrap gap-1">
            {keywords.slice(0, 10).map((keyword, idx) => (
              <span key={idx} className="inline-block px-2 py-1 text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded">
                {keyword}
              </span>
            ))}
            {keywords.length > 10 && (
              <span className="inline-block px-2 py-1 text-xs text-gray-500 dark:text-gray-400">
                +{keywords.length - 10} more
              </span>
            )}
          </div>
        </div>
      )}

      {/* Owner */}
      {supply.ownerId && (
        <div className="pt-2 border-t border-gray-100 dark:border-gray-700">
          <span className="text-xs text-gray-500 dark:text-gray-400">
            Owner: {supply.ownerId.substring(0, 8)}...
          </span>
        </div>
      )}

      {/* Credentials */}
      {supply.verifiableCredentials && supply.verifiableCredentials.length > 0 && (
        <div className="mt-3 pt-2 border-t border-gray-100 dark:border-gray-700">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Credentials:</div>
          <div className="flex flex-wrap gap-1">
            {supply.verifiableCredentials.map((cred: VerifiableCredential, idx: number) => (
              <CredentialBadge key={idx} credential={cred} />
            ))}
          </div>
        </div>
      )}

      {/* Metadata */}
      <div className="mt-2 text-xs text-gray-400 dark:text-gray-500">
        Created {new Date(assembly.created).toLocaleDateString()}
        {assembly.matchScore && ` • Match: ${Math.round(assembly.matchScore * 100)}%`}
      </div>
    </div>
  );
};

/**
 * Domain group component
 */
const DomainGroup: React.FC<{
  domain: string;
  assemblies: AssemblyWithSupply[];
  onEdit?: (id: string) => void;
  onRevoke?: (id: string) => void;
  resolveKeyword?: (hash: string) => Promise<string>;
  resolveSubject?: (hash: string) => Promise<string>;
}> = ({ domain, assemblies, onEdit, onRevoke, resolveKeyword, resolveSubject }) => {
  const [isExpanded, setIsExpanded] = React.useState(true);

  return (
    <div className="mb-6">
      {/* Domain Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 w-full p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors mb-3"
      >
        {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        <Box className="w-5 h-5 text-gray-500 dark:text-gray-400" />
        <span className="font-semibold text-lg capitalize">{domain}</span>
        <span className="ml-auto text-sm text-gray-500 dark:text-gray-400">
          {assemblies.length} {assemblies.length === 1 ? 'supply' : 'supplies'}
        </span>
      </button>

      {/* Supply Cards */}
      {isExpanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assemblies.map((assembly) => (
            <SupplyCard
              key={assembly.id}
              assembly={assembly}
              onEdit={onEdit ? () => onEdit(assembly.id) : undefined}
              onRevoke={onRevoke ? () => onRevoke(assembly.id) : undefined}
              resolveKeyword={resolveKeyword}
              resolveSubject={resolveSubject}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Main AssemblySupplyView component
 */
export const AssemblySupplyView: React.FC<AssemblySupplyViewProps> = ({
  assemblies,
  domainFilter,
  trustFilter,
  onEditSupply,
  onRevokeSupply,
  resolveKeyword,
  resolveSubject
}) => {
  // Group assemblies by domain
  const groupedByDomain = useMemo(() => {
    let filtered = assemblies;

    // Apply filters
    if (domainFilter) {
      filtered = filtered.filter(a => a.supply.domain === domainFilter);
    }

    // Group by domain
    const groups: Record<string, AssemblyWithSupply[]> = {};
    filtered.forEach(assembly => {
      const domain = assembly.supply.domain;
      if (!groups[domain]) {
        groups[domain] = [];
      }
      groups[domain].push(assembly);
    });

    return groups;
  }, [assemblies, domainFilter, trustFilter]);

  const totalSupplies = assemblies.length;
  const domains = Object.keys(groupedByDomain);

  if (assemblies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <Box className="w-16 h-16 text-gray-300 dark:text-gray-600 mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
          No Active Supplies
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md">
          You're not currently sharing any information in the network. Create assemblies to offer knowledge, capabilities, or resources.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            Active Supplies
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {totalSupplies} {totalSupplies === 1 ? 'supply' : 'supplies'} across {domains.length} {domains.length === 1 ? 'domain' : 'domains'}
          </p>
        </div>
      </div>

      {/* Domain Groups */}
      {domains.sort().map(domain => (
        <DomainGroup
          key={domain}
          domain={domain}
          assemblies={groupedByDomain[domain]}
          onEdit={onEditSupply}
          onRevoke={onRevokeSupply}
          resolveKeyword={resolveKeyword}
          resolveSubject={resolveSubject}
        />
      ))}
    </div>
  );
};
