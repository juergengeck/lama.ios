/**
 * JournalEntryContextMenu
 *
 * Context menu for journal entry actions including Chain of Trust and Assembly View
 */

import React, { useEffect, useRef } from 'react';
import type { JournalEntry } from '@lama/core/plans/JournalPlan.js';
import './JournalEntryContextMenu.css';

export interface JournalEntryContextMenuProps {
  entry: JournalEntry;
  x: number;
  y: number;
  onClose: () => void;
  onViewChainOfTrust?: (entry: JournalEntry) => void;
  onViewAssembly?: (entry: JournalEntry) => void;
}

export const JournalEntryContextMenu: React.FC<JournalEntryContextMenuProps> = ({
  entry,
  x,
  y,
  onClose,
  onViewChainOfTrust,
  onViewAssembly
}) => {
  console.log('[JournalEntryContextMenu] Component mounted at position', { x, y })
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  // Close on escape key
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleChainOfTrust = () => {
    if (onViewChainOfTrust) {
      onViewChainOfTrust(entry);
    }
    onClose();
  };

  const handleAssemblyView = () => {
    if (onViewAssembly) {
      onViewAssembly(entry);
    }
    onClose();
  };

  return (
    <div
      ref={menuRef}
      className="journal-entry-context-menu"
      style={{
        position: 'fixed',
        top: `${y}px`,
        left: `${x}px`,
        zIndex: 9999
      }}
    >
      <div className="journal-entry-context-menu-content">
        {onViewChainOfTrust && (
          <button
            className="journal-entry-context-menu-item"
            onClick={handleChainOfTrust}
          >
            <span className="journal-entry-context-menu-item-icon">🔗</span>
            <span>Chain of Trust</span>
          </button>
        )}
        {onViewAssembly && (
          <button
            className="journal-entry-context-menu-item"
            onClick={handleAssemblyView}
          >
            <span className="journal-entry-context-menu-item-icon">📦</span>
            <span>Assembly View</span>
          </button>
        )}
      </div>
    </div>
  );
};
