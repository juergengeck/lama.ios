#!/usr/bin/env node
/**
 * Group Chat Test Instance Worker
 *
 * Runs a single ONE.core instance for group chat testing.
 * Communication via HTTP API on assigned port.
 */

import fs from 'fs';
import http from 'http';
import { WebSocket } from 'ws';

// Polyfill WebSocket
global.WebSocket = WebSocket;

const INSTANCE_NAME = process.env.INSTANCE_NAME || 'test-instance';
const INSTANCE_EMAIL = process.env.INSTANCE_EMAIL || 'test@lama.one';
const INSTANCE_PORT = parseInt(process.env.INSTANCE_PORT || '9000');
const COMM_SERVER_URL = process.env.COMM_SERVER_URL || 'ws://localhost:8100';
const STORAGE_DIR = process.env.STORAGE_DIR;

if (!STORAGE_DIR) {
  console.error('ERROR: STORAGE_DIR environment variable required');
  process.exit(1);
}

let oneInstance = null;
let server = null;

/**
 * Initialize ONE.core instance
 */
async function initializeInstance() {
  console.log(`[${INSTANCE_NAME}] Initializing...`);

  // Ensure storage directory exists
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }

  // Import ONE.core
  await import('@refinio/one.core/lib/system/load-nodejs.js');
  const { initInstance } = await import('@refinio/one.core/lib/instance.js');
  const { setBaseDirOrName } = await import('@refinio/one.core/lib/system/storage-base.js');
  const { default: One } = await import('@refinio/one.models/lib/api/One.js');
  const { createRandomString } = await import('@refinio/one.core/lib/system/crypto-helpers.js');

  // Import recipes AND reverse maps
  const { default: RecipesStable } = await import('@refinio/one.models/lib/recipes/recipes-stable.js');
  const { default: RecipesExperimental } = await import('@refinio/one.models/lib/recipes/recipes-experimental.js');
  const { default: LeuteRecipes } = await import('@refinio/one.models/lib/recipes/Leute/recipes.js');
  const { default: CertificateRecipes } = await import('@refinio/one.models/lib/recipes/Certificates/CertificateRecipes.js');
  const { default: SignatureRecipes } = await import('@refinio/one.models/lib/recipes/SignatureRecipes.js');
  const { ReverseMapsExperimental } = await import('@refinio/one.models/lib/recipes/reversemaps-experimental.js');

  // Set storage directory
  setBaseDirOrName(STORAGE_DIR);

  // Initialize instance with reverse maps enabled (required for trust.affirmedBy() to work)
  const secret = await createRandomString(32);
  await initInstance({
    name: INSTANCE_NAME,
    email: INSTANCE_EMAIL,
    secret,
    directory: STORAGE_DIR,
    encryptStorage: false,
    initialRecipes: [...RecipesStable, ...RecipesExperimental, ...LeuteRecipes, ...CertificateRecipes, ...SignatureRecipes],
    initiallyEnabledReverseMapTypes: new Map(ReverseMapsExperimental)
  });

  // Create objectFilter for CHUM sync
  // This filter gates what we SHARE with peers during CHUM export
  // For HashGroups: ONLY allow if affirmed by a trusted contact (via AffirmationCertificate)
  const objectFilter = async (hash, type) => {
    // HashGroup validation: check for affirmation certificate from trusted contact
    if (type === 'HashGroup') {
      try {
        // Get list of people who have affirmed this HashGroup
        const models = oneInstance.getModels();
        const leuteModel = models.getLeuteModel();
        const trust = leuteModel.trust;

        const affirmers = await trust.affirmedBy(hash);

        if (affirmers.length === 0) {
          return false; // No affirmation certificate
        }

        // Check if any affirmer is either self (owner) or a trusted contact
        const myPersonId = await leuteModel.myMainIdentity();
        const contacts = await leuteModel.others();

        const trustedAffirmers = affirmers.filter(affirmer => {
          // affirmer is a string (SHA256IdHash), not an object
          const isSelf = affirmer === myPersonId;
          const isContact = contacts.some(contact => contact.equals(affirmer));
          return isSelf || isContact;
        });

        if (trustedAffirmers.length === 0) {
          return false; // No trusted affirmer
        }

        return true; // HashGroup is affirmed by trusted person
      } catch (error) {
        console.error(`[${INSTANCE_NAME}] ⚠️ objectFilter error for HashGroup:`, error.message);
        return false;
      }
    }

    // Allow all other object types to sync
    return true;
  };

  // Create importFilter for incoming CHUM objects (INBOUND validation)
  // This filter gates what we ACCEPT from peers - critical for security!
  const importFilter = async (hash, type) => {
    console.log(`[${INSTANCE_NAME}] 📥 importFilter called: type=${type}, hash=${hash.substring(0, 8)}`);

    // SECURITY: Never accept Access from peers (prevents malicious access policy injection)
    // But IdAccess MUST sync - it's how we discover Groups for channels
    if (type === 'Access') {
      console.log(`[${INSTANCE_NAME}] ❌ importFilter: Rejecting ${type} (security policy)`);
      return false;
    }

    // For HashGroups: use same validation as outbound (signature + trust)
    if (type === 'HashGroup') {
      // Reuse the same validation logic as objectFilter
      return await objectFilter(hash, type);
    }

    // Allow all other object types (including IdAccess)
    console.log(`[${INSTANCE_NAME}] ✅ importFilter: Allowing ${type}`);
    return true;
  };

  // Create ONE.models API with minimal config - let it use defaults
  oneInstance = new One({
    commServerUrl: COMM_SERVER_URL,
    externalModels: {},
    connectionsModelConfig: {
      commServerUrl: COMM_SERVER_URL,
      objectFilter,
      importFilter
    }
  });

  await oneInstance.init();

  // Initialize trust.core TrustModel for certificate management
  const { TrustModel } = await import('./trust.core/models/TrustModel.js');
  const models = oneInstance.getModels();
  const leuteModel = models.getLeuteModel();
  const trustedKeysManager = leuteModel.trust; // TrustedKeysManager is available via leuteModel.trust

  global.trustModel = new TrustModel(leuteModel, trustedKeysManager);
  await global.trustModel.init();
  console.log(`[${INSTANCE_NAME}] TrustModel initialized`);

  // Initialize TopicGroupManager with group sync listener
  const { TopicGroupManager } = await import('./chat.core/models/TopicGroupManager.js');
  const { storeVersionedObject, getObjectByIdHash, getAllOfType } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
  const { storeUnversionedObject, getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
  const { createAccess } = await import('@refinio/one.core/lib/access.js');
  const { calculateIdHashOfObj, calculateHashOfObj } = await import('@refinio/one.core/lib/util/object.js');

  const myPersonId = await leuteModel.myMainIdentity();

  const storageDeps = {
    storeVersionedObject,
    storeUnversionedObject,
    getObjectByIdHash,
    getObject,
    getAllOfType,
    createAccess,
    calculateIdHashOfObj,
    calculateHashOfObj
  };

  const oneCoreInstance = {
    ownerId: myPersonId,
    channelManager: models.getChannelManager(),
    topicModel: models.getTopicModel(),
    leuteModel
  };

  global.topicGroupManager = new TopicGroupManager(oneCoreInstance, storageDeps);
  global.topicGroupManager.initializeGroupSyncListener();
  console.log(`[${INSTANCE_NAME}] TopicGroupManager initialized with group sync listener`);

  // Get connections model
  const connectionsModel = models.getConnectionsModel();

  // Setup access rights after pairing (required for CHUM Person sync)
  connectionsModel.pairing.onPairingSuccess((initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, token, conn) => {
    console.log(`[${INSTANCE_NAME}] Pairing success - granting access rights to ${String(remotePersonId).substring(0, 8)}`);
    global.trustModel.trustPairingKeys(remotePersonId).catch(error => {
      console.error(`[${INSTANCE_NAME}] Failed to grant access rights after pairing:`, error);
    });
  });
  console.log(`[${INSTANCE_NAME}] Access rights handler registered`);

  // Wait for CommServer connection to be established
  if (!connectionsModel.onlineState) {
    console.log(`[${INSTANCE_NAME}] Waiting for CommServer connection...`);
    await new Promise(resolve => {
      const checkOnline = () => {
        if (connectionsModel.onlineState) {
          resolve();
        } else {
          setTimeout(checkOnline, 100);
        }
      };
      checkOnline();
    });
    console.log(`[${INSTANCE_NAME}] ✅ CommServer connected`);
  }

  console.log(`[${INSTANCE_NAME}] ✅ Initialized`);
}

/**
 * HTTP API request handler
 */
async function handleRequest(req, res) {
  const url = new URL(req.url, `http://localhost:${INSTANCE_PORT}`);

  try {
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', name: INSTANCE_NAME }));
      return;
    }

    if (url.pathname === '/person-id') {
      const models = oneInstance.getModels();
      const leuteModel = models.getLeuteModel();
      const personId = await leuteModel.myMainIdentity();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ personId }));
      return;
    }

    if (url.pathname === '/create-invitation') {
      const models = oneInstance.getModels();
      const connectionsModel = models.getConnectionsModel();
      const { createRandomString } = await import('@refinio/one.core/lib/system/crypto-helpers.js');
      const token = await createRandomString(32);
      const invitation = await connectionsModel.pairing.createInvitation(undefined, token);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ invitation }));
      return;
    }

    if (url.pathname === '/connect-using-invitation' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { invitation } = JSON.parse(body);
        const models = oneInstance.getModels();
        const connectionsModel = models.getConnectionsModel();

        console.log(`[${INSTANCE_NAME}] 🔗 Connecting using invitation...`);
        await connectionsModel.pairing.connectUsingInvitation(invitation);
        console.log(`[${INSTANCE_NAME}] ✅ Pairing complete (CHUM should auto-enable)`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      });
      return;
    }

    if (url.pathname === '/wait-for-sync' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { expectedCount } = JSON.parse(body);
        const models = oneInstance.getModels();
        const connectionsModel = models.getConnectionsModel();
        const leuteModel = models.getLeuteModel();

        // Check if already synced
        const someones = await leuteModel.others();
        console.log(`[${INSTANCE_NAME}] /wait-for-sync called, checking if already synced: others.length=${someones.length}, expected=${expectedCount}`);
        if (someones.length >= expectedCount) {
          console.log(`[${INSTANCE_NAME}] Already synced! Returning immediately`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ synced: true, count: someones.length }));
          return;
        }
        console.log(`[${INSTANCE_NAME}] Not synced yet, setting up listener...`);

        // Wait for sync event
        let listener;
        const timeout = setTimeout(() => {
          listener();
          res.writeHead(408, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Sync timeout' }));
        }, 30000);

        listener = leuteModel.onNewOneInstanceEndpoint.listen(async () => {
          const someones = await leuteModel.others();
          console.log(`[${INSTANCE_NAME}] onNewOneInstanceEndpoint fired, others.length=${someones.length}, expected=${expectedCount}`);
          if (someones.length >= expectedCount) {
            clearTimeout(timeout);
            listener();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ synced: true, count: someones.length }));
          }
        });
      });
      return;
    }

    if (url.pathname === '/connections') {
      const models = oneInstance.getModels();
      const connectionsModel = models.getConnectionsModel();
      const connections = connectionsModel.leuteConnectionsModule.connectionsInfo();
      console.log(`[${INSTANCE_NAME}] /connections called, connections.length=${connections.length}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connections: connections.map(c => c.id) }));
      return;
    }

    if (url.pathname === '/create-hashgroup' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { participantIds } = JSON.parse(body);

        try {
          console.log(`[${INSTANCE_NAME}] Creating HashGroup with ${participantIds.length} participants`);

          const { storeUnversionedObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
          const { calculateHashOfObj } = await import('@refinio/one.core/lib/util/object.js');

          // Create HashGroup object (unversioned)
          // Use Set instead of Array for person to enable reverse map creation
          const hashGroup = {
            $type$: 'HashGroup',
            person: new Set(participantIds)
          };

          const storeResult = await storeUnversionedObject(hashGroup);
          // Extract hash from result (storeUnversionedObject returns {hash, obj})
          const hash = typeof storeResult === 'string' ? storeResult : storeResult.hash;
          console.log(`[${INSTANCE_NAME}] ✅ HashGroup created: ${hash.substring(0, 8)}`);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, hash }));
        } catch (error) {
          console.error(`[${INSTANCE_NAME}] Error creating HashGroup:`, error);
          throw error;
        }
      });
      return;
    }

    if (url.pathname === '/setup-group-topic' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { topicId, participantIds } = JSON.parse(body);

        try {
          // Use global TopicGroupManager (initialized at startup with group sync listener)
          console.log(`[${INSTANCE_NAME}] Creating group topic with ${participantIds.length} participants`);
          const topic = await global.topicGroupManager.createGroupTopic(
            topicId,  // topicName
            topicId,  // topicId
            participantIds,  // participantIds
            false  // autoAddChumConnections
          );

          console.log(`[${INSTANCE_NAME}] ✅ Group topic created: ${topic.id}`);

          // Get the group ID hash from the cache
          const groupIdHash = await global.topicGroupManager.getGroupForTopic(topicId);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, topicId: topic.id, groupIdHash }));
        } catch (error) {
          console.error(`[${INSTANCE_NAME}] Error setting up group topic:`, error);
          throw error;
        }
      });
      return;
    }

    if (url.pathname === '/grant-access-only' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { hashGroupHash, participantIds } = JSON.parse(body);

        try {
          console.log(`[${INSTANCE_NAME}] Granting access to HashGroup ${hashGroupHash.substring(0, 8)} WITHOUT certificate`);

          // Grant access WITHOUT creating AffirmationCertificate
          const { createAccess } = await import('@refinio/one.core/lib/access.js');
          const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');

          await createAccess([
            {
              object: hashGroupHash,  // Use 'object' for unversioned HashGroup, not 'id'
              person: participantIds,
              group: [],
              mode: SET_ACCESS_MODE.ADD
            }
          ]);
          console.log(`[${INSTANCE_NAME}] ✅ Access granted (NO certificate created)`);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } catch (error) {
          console.error(`[${INSTANCE_NAME}] Error granting access:`, error);
          throw error;
        }
      });
      return;
    }

    if (url.pathname === '/create-hashgroup-certificates' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { hashGroupHash, participantIds } = JSON.parse(body);

        try {
          console.log(`[${INSTANCE_NAME}] Creating AffirmationCertificate for HashGroup ${hashGroupHash.substring(0, 8)}`);

          const models = oneInstance.getModels();
          const leuteModel = models.getLeuteModel();
          const trust = leuteModel.trust;

          // Create AffirmationCertificate (this is the attestation that validates the HashGroup)
          await trust.affirm(hashGroupHash);
          console.log(`[${INSTANCE_NAME}] ✅ AffirmationCertificate created`);

          // Grant access to all participants so HashGroup can sync via CHUM
          const { createAccess } = await import('@refinio/one.core/lib/access.js');
          const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');

          await createAccess([
            {
              object: hashGroupHash,  // FIXED: Use 'object' for unversioned HashGroup, not 'id'
              person: participantIds,
              group: [],
              mode: SET_ACCESS_MODE.ADD
            }
          ]);
          console.log(`[${INSTANCE_NAME}] ✅ Access granted to ${participantIds.length} participants`);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } catch (error) {
          console.error(`[${INSTANCE_NAME}] Error creating HashGroup certificates:`, error);
          throw error;
        }
      });
      return;
    }

    if (url.pathname === '/create-group-certificates' && req.method === 'POST') {
      console.log(`[${INSTANCE_NAME}] 🔵 /create-group-certificates endpoint hit`);
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { groupIdHash, participantIds } = JSON.parse(body);
        console.log(`[${INSTANCE_NAME}] 🔵 Received groupIdHash: ${groupIdHash?.substring(0, 8)}, participants: ${participantIds?.length}`);

        try {
          console.log(`[${INSTANCE_NAME}] Creating Group AffirmationCertificate and access grants for ${participantIds.length} participants`);

          const models = oneInstance.getModels();
          const leuteModel = models.getLeuteModel();
          const trust = leuteModel.trust; // TrustedKeysManager

          // Create AffirmationCertificate for the Group (attestation of validity)
          await trust.affirm(groupIdHash);
          console.log(`[${INSTANCE_NAME}] ✅ Created AffirmationCertificate for Group ${groupIdHash.substring(0, 8)}`);

          // Grant all participants access to the Group (certificates sync automatically via CHUM)
          const { createAccess } = await import('@refinio/one.core/lib/access.js');
          const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');

          await createAccess([
            {
              id: groupIdHash,
              person: participantIds,  // All participants get access to the Group
              group: [],
              mode: SET_ACCESS_MODE.ADD
            }
          ]);

          console.log(`[${INSTANCE_NAME}] ✅ Group access granted to ${participantIds.length} participants`);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } catch (error) {
          console.error(`[${INSTANCE_NAME}] Error creating group certificates:`, error);
          throw error;
        }
      });
      return;
    }

    if (url.pathname === '/has-hashgroup' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { hash } = JSON.parse(body);

        try {
          const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
          const hashGroup = await getObject(hash);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ exists: !!hashGroup }));
        } catch (error) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ exists: false }));
        }
      });
      return;
    }

    // Note: No manual CHUM export trigger needed - CHUM with keepRunning: true
    // automatically discovers newly accessible objects when objectFilter passes

    if (url.pathname === '/has-topic' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { topicId } = JSON.parse(body);
        const models = oneInstance.getModels();
        const topicModel = models.getTopicModel();
        const channelManager = models.getChannelManager();
        const leuteModel = models.getLeuteModel();

        try {
          // Check if topic exists
          const topic = await topicModel.topics.queryById(topicId);

          // Check if we have a channel for this topic
          const myPersonId = await leuteModel.myMainIdentity();
          const hasChannel = await channelManager.hasChannel(topicId, myPersonId);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ hasTopic: !!topic, hasChannel }));
        } catch (error) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ hasTopic: false, hasChannel: false }));
        }
      });
      return;
    }

    if (url.pathname === '/send-message' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { message, topicId } = JSON.parse(body);
        const models = oneInstance.getModels();
        const topicModel = models.getTopicModel();
        const leuteModel = models.getLeuteModel();

        // Get my person ID to use as channel owner
        const myPersonId = await leuteModel.myMainIdentity();

        // Enter topic room using the topic ID (topic should already be set up)
        const topicRoom = await topicModel.enterTopicRoom(topicId);

        // Send message - channelOwner identifies which participant's channel to use
        await topicRoom.sendMessage(message, undefined, myPersonId);
        console.log(`[${INSTANCE_NAME}] Sent message to topic ${topicId}: "${message}"`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      });
      return;
    }

    if (url.pathname === '/get-messages' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { topicId } = JSON.parse(body);
        const models = oneInstance.getModels();
        const topicModel = models.getTopicModel();

        // Enter topic room
        const topicRoom = await topicModel.enterTopicRoom(topicId);

        // Retrieve all messages (should aggregate from all participants' channels)
        const messages = await topicRoom.retrieveAllMessages();

        console.log(`[${INSTANCE_NAME}] Retrieved ${messages.length} messages from topic ${topicId}`);
        if (messages.length > 0) {
          console.log(`[${INSTANCE_NAME}] Messages:`, messages.map(m => `"${m.text}" from ${m.sender?.substring(0,8)}`));
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          messages: messages.map(m => ({
            text: m.text,
            sender: m.sender
          }))
        }));
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  } catch (error) {
    console.error(`[${INSTANCE_NAME}] Error:`, error);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: error.message }));
  }
}

/**
 * Start HTTP API server
 */
async function startServer() {
  server = http.createServer(handleRequest);

  return new Promise((resolve, reject) => {
    server.listen(INSTANCE_PORT, () => {
      console.log(`[${INSTANCE_NAME}] HTTP API listening on port ${INSTANCE_PORT}`);
      resolve();
    });

    server.on('error', reject);
  });
}

/**
 * Cleanup
 */
async function cleanup() {
  console.log(`[${INSTANCE_NAME}] Shutting down...`);

  if (server) {
    server.close();
  }

  if (oneInstance) {
    await oneInstance.shutdown();
  }

  console.log(`[${INSTANCE_NAME}] ✅ Shutdown complete`);
}

// Main execution
async function main() {
  try {
    await initializeInstance();
    await startServer();
    console.log(`[${INSTANCE_NAME}] ✅ Ready`);
  } catch (error) {
    console.error(`[${INSTANCE_NAME}] Failed to start:`, error);
    process.exit(1);
  }
}

// Handle signals
process.on('SIGINT', async () => {
  await cleanup();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await cleanup();
  process.exit(0);
});

main();
