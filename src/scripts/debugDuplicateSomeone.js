/**
 * Debug Script: Duplicate Someone Objects Analysis
 * 
 * This script analyzes and helps fix duplicate Someone objects that violate
 * content-addressed database principles. It uses ONE core APIs to understand
 * the relationship between Person IDs and Someone objects.
 * 
 * Usage:
 * 1. Import and run this script from the app
 * 2. Review the detailed analysis output
 * 3. Follow recommendations to fix violations
 */

import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query.js';
import { SomeoneManagementService } from '../services/SomeoneManagementService';

/**
 * Comprehensive diagnosis of duplicate Someone objects
 * @param {any} leuteModel - Initialized LeuteModel instance
 */
export async function diagnoseDuplicateSomeoneObjects(leuteModel) {
  console.log('='.repeat(80));
  console.log('🔍 DUPLICATE SOMEONE OBJECTS DIAGNOSIS');
  console.log('='.repeat(80));
  
  try {
    const someoneService = new SomeoneManagementService(leuteModel);
    
    console.log('\n📊 PHASE 1: Basic Analysis');
    console.log('-'.repeat(40));
    
    // Get comprehensive analysis
    const analysis = await someoneService.getComprehensiveDuplicateAnalysis();
    
    console.log(`Total Person IDs analyzed: ${analysis.totalPersonIds}`);
    console.log(`Person IDs with duplicates: ${analysis.duplicatePersonIds}`);
    console.log(`\n${analysis.summary}\n`);
    
    if (analysis.violations.length > 0) {
      console.log('\n🚨 PHASE 2: Detailed Violation Analysis');
      console.log('-'.repeat(40));
      
      for (let i = 0; i < analysis.violations.length; i++) {
        const violation = analysis.violations[i];
        console.log(`\n${i + 1}. Person ID: ${violation.personId}`);
        console.log(`   Duplicate Count: ${violation.duplicateCount}`);
        console.log(`   Correct Someone ID: ${violation.correctSomeoneId || 'Unknown'}`);
        console.log(`   Analysis: ${violation.analysis}`);
      }
      
      console.log('\n🔧 PHASE 3: Recommendations');
      console.log('-'.repeat(40));
      console.log('1. Use LeuteModel.getSomeone(personId) instead of direct Someone object access');
      console.log('2. Ensure all profile creation goes through LeuteModel.addProfileFromResult()');
      console.log('3. Avoid creating Someone objects outside of the LeuteModel system');
      console.log('4. Check for orphaned Someone objects that are not in contacts');
      
      console.log('\n⚡ PHASE 4: ONE Core Validation');
      console.log('-'.repeat(40));
      
      // Validate using ONE core APIs
      const someoneModels = await leuteModel.others();
      const currentUser = await leuteModel.me();
      if (currentUser) someoneModels.push(currentUser);
      
      console.log(`LeuteModel reports ${someoneModels.length} Someone objects in contacts`);
      
      // Check each Someone object against ONE core
      for (let i = 0; i < Math.min(someoneModels.length, 5); i++) { // Limit to first 5 for readability
        const someone = someoneModels[i];
        try {
          const personId = await someone.mainIdentity();
          const oneCoreSomeones = await getOnlyLatestReferencingObjsHashAndId(personId, 'Someone');
          
          console.log(`\nSomeone ${i + 1}:`);
          console.log(`  Someone ID: ${someone.idHash?.substring(0, 16)}...`);
          console.log(`  Person ID: ${personId.toString().substring(0, 16)}...`);
          console.log(`  ONE core reports: ${oneCoreSomeones.length} Someone objects for this Person`);
          
          if (oneCoreSomeones.length > 1) {
            console.log(`  ⚠️ VIOLATION: Multiple Someone objects found:`);
            oneCoreSomeones.forEach((ref, idx) => {
              console.log(`     ${idx + 1}. ${ref.idHash.substring(0, 16)}...`);
            });
          } else {
            console.log(`  ✅ OK: Proper 1:1 relationship`);
          }
        } catch (error) {
          console.log(`  ❌ Error analyzing Someone ${i + 1}: ${error.message}`);
        }
      }
      
      if (someoneModels.length > 5) {
        console.log(`\n... (${someoneModels.length - 5} more Someone objects not shown)`);
      }
    }
    
    console.log('\n🎯 PHASE 5: Content-Addressed Database Principles');
    console.log('-'.repeat(40));
    console.log('The ONE ecosystem follows content-addressed database principles:');
    console.log('• Person objects are identified by email (content-addressed)');
    console.log('• Each Person ID should have exactly ONE Someone object in contacts');
    console.log('• Someone objects group profiles for privacy management');
    console.log('• Profiles describe persons in different contexts');
    console.log('');
    console.log('Correct relationship chain:');
    console.log('  Person ID ← Someone ID ← Profile IDs');
    console.log('  (1)       ← (1)        ← (many)');
    
    console.log('\n📝 PHASE 6: Next Steps');
    console.log('-'.repeat(40));
    
    if (analysis.violations.length === 0) {
      console.log('✅ No violations found! Your content-addressed database is properly structured.');
      console.log('Continue using LeuteModel APIs for all Person/Someone/Profile operations.');
    } else {
      console.log('🔧 To fix the violations:');
      console.log('1. Review the duplicate analysis above');
      console.log('2. Identify how duplicate Someone objects were created');
      console.log('3. Use LeuteModel.getSomeone(personId) to get the correct Someone');
      console.log('4. Consider consolidating orphaned Someone objects');
      console.log('5. Update contact creation code to use proper LeuteModel patterns');
    }
    
  } catch (error) {
    console.error('❌ Diagnosis failed:', error);
    console.error('Stack trace:', error.stack);
  }
  
  console.log('\n' + '='.repeat(80));
  console.log('🏁 DIAGNOSIS COMPLETE');
  console.log('='.repeat(80));
}

/**
 * Quick check for duplicate Someone objects
 * @param {any} leuteModel - Initialized LeuteModel instance
 * @returns {Promise<boolean>} True if duplicates found
 */
export async function quickDuplicateCheck(leuteModel) {
  try {
    const someoneService = new SomeoneManagementService(leuteModel);
    const analysis = await someoneService.getComprehensiveDuplicateAnalysis();
    
    if (analysis.duplicatePersonIds > 0) {
      console.warn(`⚠️ Found ${analysis.duplicatePersonIds} Person IDs with duplicate Someone objects`);
      console.warn('Run diagnoseDuplicateSomeoneObjects() for detailed analysis');
      return true;
    } else {
      console.log('✅ No duplicate Someone objects detected');
      return false;
    }
  } catch (error) {
    console.error('❌ Quick duplicate check failed:', error);
    return false;
  }
}

/**
 * Test if a specific Person ID has proper Someone relationship
 * @param {any} leuteModel - Initialized LeuteModel instance
 * @param {string} personId - Person ID to test
 */
export async function testPersonSomeoneRelationship(leuteModel, personId) {
  try {
    console.log(`\n🔍 Testing Person-Someone relationship for: ${personId.substring(0, 16)}...`);
    
    // Method 1: Use LeuteModel.getSomeone() (recommended)
    const someoneFromLeute = await leuteModel.getSomeone(personId);
    console.log(`LeuteModel.getSomeone(): ${someoneFromLeute ? someoneFromLeute.idHash.substring(0, 16) + '...' : 'null'}`);
    
    // Method 2: Use ONE core reverse map
    const referencingSomeones = await getOnlyLatestReferencingObjsHashAndId(personId, 'Someone');
    console.log(`ONE core reverse map: ${referencingSomeones.length} Someone objects found`);
    
    if (referencingSomeones.length > 1) {
      console.warn('⚠️ Multiple Someone objects found (violation):');
      referencingSomeones.forEach((ref, idx) => {
        console.warn(`  ${idx + 1}. ${ref.idHash.substring(0, 16)}...`);
      });
    }
    
    // Check if LeuteModel Someone is in the ONE core list
    if (someoneFromLeute && referencingSomeones.length > 0) {
      const isInOneCoreList = referencingSomeones.some(ref => ref.idHash === someoneFromLeute.idHash);
      console.log(`LeuteModel Someone in ONE core list: ${isInOneCoreList ? '✅ Yes' : '❌ No'}`);
    }
    
    return {
      leuteModelSomeone: someoneFromLeute?.idHash,
      oneCoreCount: referencingSomeones.length,
      oneCoreReferences: referencingSomeones.map(ref => ref.idHash),
      hasViolation: referencingSomeones.length > 1
    };
    
  } catch (error) {
    console.error(`❌ Failed to test Person-Someone relationship: ${error.message}`);
    return null;
  }
} 