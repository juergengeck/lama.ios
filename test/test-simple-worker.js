/**
 * Simple Worker for CHUM Sync Test
 *
 * Minimal worker that:
 * - Initializes ONE.core
 * - Handles pairing
 * - Creates Group + Certificate with Access grants
 * - Verifies object reception via CHUM
 */

import http from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = parseInt(process.argv[2] || '8201');
const INSTANCE_EMAIL = process.argv[3] || 'test@test.com';
const INSTANCE_NAME = process.argv[4] || 'TestInstance';
const STORAGE_DIR = join(__dirname, `.test-storage-${PORT}`);

let leuteModel;
let channelManager;
let connectionsModel;

// Initialize ONE.core instance
async function initializeInstance() {
  try {
    console.log(`[${INSTANCE_NAME}] Initializing...`);

    // Import ONE.core
    await import('@refinio/one.core/lib/system/load-nodejs.js');
    const { initInstance } = await import('@refinio/one.core/lib/instance.js');
    const { setBaseDirOrName } = await import('@refinio/one.core/lib/system/storage-base.js');
    const { default: One } = await import('@refinio/one.models/lib/api/One.js');
    const { createRandomString } = await import('@refinio/one.core/lib/system/crypto-helpers.js');

    // Import recipes
    const { CORE_RECIPES } = await import('@refinio/one.core/lib/recipes.js');
    const { default: RecipesStable } = await import('@refinio/one.models/lib/recipes/recipes-stable.js');
    const { default: RecipesExperimental } = await import('@refinio/one.models/lib/recipes/recipes-experimental.js');
    const { default: LeuteRecipes } = await import('@refinio/one.models/lib/recipes/Leute/recipes.js');
    const { default: CertificateRecipes } = await import('@refinio/one.models/lib/recipes/Certificates/CertificateRecipes.js');
    const { default: SignatureRecipes } = await import('@refinio/one.models/lib/recipes/SignatureRecipes.js');
    const { default: TrustRecipes } = await import('./trust.core/recipes/recipes.js');
    const { ReverseMapsExperimental } = await import('@refinio/one.models/lib/recipes/reversemaps-experimental.js');

    // Set storage directory
    setBaseDirOrName(STORAGE_DIR);

    // Initialize instance
    const secret = await createRandomString(32);
    await initInstance({
      name: INSTANCE_NAME,
      email: INSTANCE_EMAIL,
      secret,
      directory: STORAGE_DIR,
      encryptStorage: false,
      initialRecipes: [...CORE_RECIPES, ...RecipesStable, ...RecipesExperimental, ...LeuteRecipes, ...CertificateRecipes, ...SignatureRecipes, ...TrustRecipes],
      initiallyEnabledReverseMapTypes: ReverseMapsExperimental ? new Map(ReverseMapsExperimental) : undefined
    });

    // Create models manually (like lama.electron does)
    const { default: LeuteModel } = await import('@refinio/one.models/lib/models/Leute/LeuteModel.js');
    const { default: ChannelManager } = await import('@refinio/one.models/lib/models/ChannelManager.js');
    const { default: ConnectionsModel } = await import('@refinio/one.models/lib/models/ConnectionsModel.js');

    const COMM_SERVER_URL = 'ws://localhost:8200';

    leuteModel = new LeuteModel(COMM_SERVER_URL, true);
    await leuteModel.init();

    channelManager = new ChannelManager(leuteModel);
    await channelManager.init();

    connectionsModel = new ConnectionsModel(leuteModel, { commServerUrl: COMM_SERVER_URL, enabledReverseMapTypes: ReverseMapsExperimental });
    await connectionsModel.init();

    // Set up pairing success handler for trust certificates
    connectionsModel.pairing.onPairingSuccess(async (initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId) => {
      console.log(`[${INSTANCE_NAME}] 📡 Pairing success with ${remotePersonId.substring(0, 8)}`);

      // Grant trust certificate (required for CHUM sync)
      const { getAllEntries } = await import('@refinio/one.core/lib/reverse-map-query.js');
      const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
      const { default: ProfileModel } = await import('@refinio/one.models/lib/models/Leute/ProfileModel.js');

      const keys = await getAllEntries(remotePersonId, 'Keys');
      if (keys.length > 0) {
        const key = await getObject(keys[0]);
        const signKey = {
          $type$: 'SignKey',
          key: key.publicSignKey
        };

        const profile = await ProfileModel.constructWithNewProfile(
          remotePersonId,
          localPersonId,
          'default',
          [],
          [signKey]
        );

        await leuteModel.trust.certify('TrustKeysCertificate', { profile: profile.loadedVersion });
        await leuteModel.trust.refreshCaches();
        console.log(`[${INSTANCE_NAME}] ✅ Trust certificate created for ${remotePersonId.substring(0, 8)}`);
      }
    });

    console.log(`[${INSTANCE_NAME}] ✅ Initialized`);

  } catch (error) {
    console.error(`[${INSTANCE_NAME}] Fatal error:`, error);
    process.exit(1);
  }
}

// HTTP server to handle test commands
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  try {
    // GET /status
    if (url.pathname === '/status' && req.method === 'GET') {
      const myId = await leuteModel.myMainIdentity();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ myId }));
      return;
    }

    // POST /create-invite
    if (url.pathname === '/create-invite' && req.method === 'POST') {
      const invitation = await connectionsModel.pairing.createInvitation();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ inviteUrl: invitation.url }));
      return;
    }

    // POST /accept-invite
    if (url.pathname === '/accept-invite' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { inviteUrl } = JSON.parse(body);
        const { getPairingInformation } = await import('@refinio/one.models/lib/api/utils/paring.js');
        const invitation = getPairingInformation(inviteUrl);
        await connectionsModel.pairing.connectUsingInvitation(invitation);
        res.writeHead(200);
        res.end();
      });
      return;
    }

    // GET /contacts
    if (url.pathname === '/contacts' && req.method === 'GET') {
      const others = await leuteModel.others();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ contacts: others }));
      return;
    }

    // POST /create-group-simple - Create ONE Group + ONE Certificate
    if (url.pathname === '/create-group-simple' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { members } = JSON.parse(body);

        const { storeVersionedObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
        const { storeUnversionedObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
        const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
        const { createAccess } = await import('@refinio/one.core/lib/access.js');
        const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');

        // 1. Create HashGroup (unversioned)
        const hashGroup = {
          $type$: 'HashGroup',
          members: members
        };
        const hashGroupResult = await storeUnversionedObject(hashGroup);

        // 2. Create Group (versioned)
        const group = {
          $type$: 'Group',
          name: 'TestGroup',
          hashGroup: hashGroupResult.hash
        };
        const groupResult = await storeVersionedObject(group);
        const groupIdHash = await calculateIdHashOfObj(group);

        console.log(`[${INSTANCE_NAME}] ✅ Created Group: ${groupIdHash.substring(0, 8)}`);

        // 3. Create AffirmationCertificate
        const certResult = await leuteModel.trust.certify('AffirmationCertificate', {
          data: groupIdHash
        });

        console.log(`[${INSTANCE_NAME}] ✅ Created Certificate: ${certResult.certificate.hash.substring(0, 8)}`);

        // 4. Grant Bob access to BOTH objects (hash-based, no Leute.group[] needed)
        const myId = await leuteModel.myMainIdentity();
        const bobId = members.find(m => m !== myId);

        await createAccess([
          // Grant access to HashGroup
          { object: hashGroupResult.hash, person: [bobId], group: [], mode: SET_ACCESS_MODE.ADD },
          // Grant access to Group (specific version)
          { object: groupResult.hash, person: [bobId], group: [], mode: SET_ACCESS_MODE.ADD },
          // Grant access to Certificate
          { object: certResult.certificate.hash, person: [bobId], group: [], mode: SET_ACCESS_MODE.ADD },
          // Grant access to Signature
          { object: certResult.signature.hash, person: [bobId], group: [], mode: SET_ACCESS_MODE.ADD },
          // Grant access to License
          { object: certResult.license.hash, person: [bobId], group: [], mode: SET_ACCESS_MODE.ADD }
        ]);

        console.log(`[${INSTANCE_NAME}] ✅ Granted access to ${bobId.substring(0, 8)}`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          groupIdHash,
          groupHash: groupResult.hash,
          hashGroupHash: hashGroupResult.hash,
          certificateHash: certResult.certificate.hash,
          signatureHash: certResult.signature.hash,
          licenseHash: certResult.license.hash
        }));
      });
      return;
    }

    // POST /verify-objects - Check if Bob received objects
    if (url.pathname === '/verify-objects' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const { groupIdHash, certificateHash } = JSON.parse(body);

        const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
        const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');

        let hasGroup = false;
        let hasCertificate = false;

        try {
          await getObjectByIdHash(groupIdHash);
          hasGroup = true;
          console.log(`[${INSTANCE_NAME}] ✅ Has Group: ${groupIdHash.substring(0, 8)}`);
        } catch (e) {
          console.log(`[${INSTANCE_NAME}] ❌ Missing Group: ${e.message}`);
        }

        try {
          await getObject(certificateHash);
          hasCertificate = true;
          console.log(`[${INSTANCE_NAME}] ✅ Has Certificate: ${certificateHash.substring(0, 8)}`);
        } catch (e) {
          console.log(`[${INSTANCE_NAME}] ❌ Missing Certificate: ${e.message}`);
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ hasGroup, hasCertificate }));
      });
      return;
    }

    res.writeHead(404);
    res.end('Not found');

  } catch (error) {
    console.error(`[${INSTANCE_NAME}] Error:`, error);
    res.writeHead(500);
    res.end(JSON.stringify({ error: error.message }));
  }
});

// Start
initializeInstance().then(() => {
  server.listen(PORT, () => {
    console.log(`[${INSTANCE_NAME}] HTTP server listening on port ${PORT}`);
  });
});
