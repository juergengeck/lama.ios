/**
 * Test to verify HashGroup children detection
 */

import { determineChildrenWithMetadataSync } from '@refinio/one.core/lib/util/determine-children-with-metadata.js';

// Create a test HashGroup object
const hashGroup = {
    $type$: 'HashGroup',
    person: [
        'c55ff443709bbc63c7efe98671043a0326d15aea5850dd7a66548174a28e3eda',  // Alice
        '9cc266f55c35495b524266010bea7c807c04c4cdaeeb1bef2f897b7d859ff7d5',  // Bob
        '5e4681ff03b9a9077792f65772036742afb6814839ff7bbd17fa88236c8c762e'   // Charlie
    ]
};

console.log('Testing HashGroup children detection...');
console.log('HashGroup object:', JSON.stringify(hashGroup, null, 2));

const children = determineChildrenWithMetadataSync(hashGroup);

console.log(`\nFound ${children.length} children:`);
children.forEach((child, i) => {
    console.log(`  ${i + 1}. Type: ${child.type}, Hash: ${child.hash.substring(0, 8)}..., Path: ${child.path}`);
});

if (children.length === 0) {
    console.log('\n❌ BUG CONFIRMED: determineChildrenWithMetadataSync returns 0 children for HashGroup!');
    console.log('   This means iterateObjectsSync is not processing array items with type "referenceToId"');
} else {
    console.log('\n✅ HashGroup children detected correctly!');
}
