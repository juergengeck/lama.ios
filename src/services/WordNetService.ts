import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';

/**
 * Interface for WordNet search results
 */
export interface WordNetResult {
  word: string;
  pos: string;  // Part of speech
  synsetOffset: number;
  definition: string;
  synonyms: string[];
  hypernyms: string[];
  hyponyms: string[];
}

/**
 * Service for WordNet integration
 * Provides semantic analysis capabilities for the AI assistant
 * 
 * Required Assets:
 * - Place the WordNet SQLite database file at 'assets/wordnet/wordnet.db'
 * - The database should be in SQLite format with the following schema:
 *   - synsets: Contains word definitions and relationships
 *   - words: Maps words to their synsets
 *   - semlinks: Contains semantic relationships between synsets
 * 
 * You can download a pre-built WordNet SQLite database from:
 * https://github.com/nltk/nltk_data/tree/gh-pages/packages/corpora/wordnet
 */
export class WordNetService {
  private dbPath: string | null = null;
  private initialized = false;

  /**
   * Initialize WordNet database
   * Downloads and sets up the WordNet database if not already present
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Get storage directory for WordNet data
      const storageDir = `${await getStorageDir(STORAGE.PRIVATE)}/wordnet`;
      await FileSystem.makeDirectoryAsync(storageDir, { intermediates: true });

      // Check if database exists
      const dbPath = `${storageDir}/wordnet.db`;
      const dbInfo = await FileSystem.getInfoAsync(dbPath);

      if (!dbInfo.exists) {
        // Load WordNet database from assets
        const asset = Asset.fromModule(require('../../assets/wordnet/wordnet.db'));
        await asset.downloadAsync();
        
        if (!asset.localUri) {
          throw new Error('WordNet database asset not found. Please ensure assets/wordnet/wordnet.db exists.');
        }

        // Copy to storage
        await FileSystem.copyAsync({
          from: asset.localUri,
          to: dbPath
        });
      }

      this.dbPath = dbPath;
      this.initialized = true;
    } catch (error) {
      console.error('Failed to initialize WordNet:', error);
      throw error;
    }
  }

  /**
   * Search for a word in WordNet
   * @param word Word to search for
   * @returns Array of WordNet results
   */
  async search(word: string): Promise<WordNetResult[]> {
    if (!this.initialized) {
      throw new Error('WordNet not initialized');
    }

    try {
      // TODO: Implement actual WordNet search using SQLite
      // For now, return mock data
      return [{
        word,
        pos: 'n',
        synsetOffset: 0,
        definition: 'Mock definition',
        synonyms: ['synonym1', 'synonym2'],
        hypernyms: ['hypernym1'],
        hyponyms: ['hyponym1']
      }];
    } catch (error) {
      console.error('WordNet search failed:', error);
      throw error;
    }
  }

  /**
   * Get related concepts for a word
   * @param word Word to find related concepts for
   * @returns Array of related words and their relationships
   */
  async getRelatedConcepts(word: string): Promise<{
    word: string;
    relationship: 'synonym' | 'hypernym' | 'hyponym';
    similarity: number;
  }[]> {
    if (!this.initialized) {
      throw new Error('WordNet not initialized');
    }

    try {
      const results = await this.search(word);
      const related: {
        word: string;
        relationship: 'synonym' | 'hypernym' | 'hyponym';
        similarity: number;
      }[] = [];

      for (const result of results) {
        // Add synonyms
        result.synonyms.forEach(synonym => {
          related.push({
            word: synonym,
            relationship: 'synonym',
            similarity: 1.0
          });
        });

        // Add hypernyms
        result.hypernyms.forEach(hypernym => {
          related.push({
            word: hypernym,
            relationship: 'hypernym',
            similarity: 0.8
          });
        });

        // Add hyponyms
        result.hyponyms.forEach(hyponym => {
          related.push({
            word: hyponym,
            relationship: 'hyponym',
            similarity: 0.6
          });
        });
      }

      return related;
    } catch (error) {
      console.error('Failed to get related concepts:', error);
      throw error;
    }
  }

  /**
   * Calculate semantic similarity between two words
   * @param word1 First word
   * @param word2 Second word
   * @returns Similarity score between 0 and 1
   */
  async calculateSimilarity(word1: string, word2: string): Promise<number> {
    if (!this.initialized) {
      throw new Error('WordNet not initialized');
    }

    try {
      // TODO: Implement proper similarity calculation
      // For now, return mock similarity
      return 0.5;
    } catch (error) {
      console.error('Failed to calculate similarity:', error);
      throw error;
    }
  }

  /**
   * Extract key concepts from text
   * @param text Text to analyze
   * @returns Array of key concepts and their importance scores
   */
  async extractConcepts(text: string): Promise<{
    concept: string;
    importance: number;
    relatedTerms: string[];
  }[]> {
    if (!this.initialized) {
      throw new Error('WordNet not initialized');
    }

    try {
      // TODO: Implement proper concept extraction
      // For now, return mock concepts
      const words = text.toLowerCase().split(/\W+/).filter(w => w.length > 3);
      const concepts = new Set(words);

      return Array.from(concepts).map(concept => ({
        concept,
        importance: Math.random(),
        relatedTerms: []
      }));
    } catch (error) {
      console.error('Failed to extract concepts:', error);
      throw error;
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    this.initialized = false;
    this.dbPath = null;
  }
} 