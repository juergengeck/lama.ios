# Quickstart: Group Chat Attestation Test

**Date**: 2025-10-29
**Feature**: Group Chat Attestation Test

## Overview

This guide explains how to run the group chat attestation test that validates group object distribution with attestation certificates and group chat functionality.

---

## Prerequisites

1. **Node.js**: Version 16+ with ES modules support
2. **Dependencies**: All project dependencies installed
   ```bash
   npm install
   ```
3. **Build artifacts**: Core modules built (if required)
   ```bash
   npm run build
   ```

---

## Running the Test

### Basic Execution

From the repository root:

```bash
node test/integration/test-group-chat-attestation.js
```

### Expected Output

The test produces detailed console output showing:

```
Starting Group Chat Attestation Test
=====================================

[Setup] Starting CommServer on port 26001...
[Setup] CommServer started successfully

[Setup] Initializing peer instances...
[Setup] Alice initialized (storage: /tmp/test-xxxx/alice)
[Setup] Bob initialized (storage: /tmp/test-xxxx/bob)
[Setup] Charlie initialized (storage: /tmp/test-xxxx/charlie)

[Test] Establishing P2P connections...
[Test] Alice ↔ Bob connection established
[Test] Alice ↔ Charlie connection established

[Test] Creating group object with attestation...
[Test] HashGroup created: abc123...
[Test] Group created: def456...
[Test] AffirmationCertificate created and signed by Alice

[Test] Waiting for CHUM synchronization...
[Test] Bob received group object (5.2s)
[Test] Charlie received group object (5.4s)

✓ Test Objective 1: Group object distribution - PASSED

[Test] Creating group chat...
[Test] Topic created: ghi789...
[Test] Alice created channel
[Test] Bob created channel
[Test] Charlie created channel

[Test] Charlie sending test message...
[Test] Message sent: "Hello from Charlie"

[Test] Waiting for message synchronization...
[Test] Alice received message (2.1s)
[Test] Bob received message (2.3s)

✓ Test Objective 2: Group chat communication - PASSED

[Cleanup] Shutting down peer instances...
[Cleanup] Stopping CommServer...
[Cleanup] Removing temporary storage...

=====================================
ALL TESTS PASSED
Total time: 18.7s
```

---

## Test Objectives

### Objective 1: Group Object Distribution

**What it validates**:
- Group objects protected by attestation certificates are distributed to all authorized members
- Object filters correctly enforce attestation requirement
- CHUM protocol synchronizes attested objects

**Success criteria**:
- All three peers (Alice, Bob, Charlie) have the group object
- Group object content is identical across all peers
- Object was blocked before certificate, allowed after

### Objective 2: Group Chat Communication

**What it validates**:
- Group chat can be established with attested group
- Messages sent by any member are received by all others
- Message content integrity is maintained

**Success criteria**:
- Group chat session established with all three members
- Test message sent by Charlie
- Alice and Bob both receive Charlie's message
- Message content is identical for all recipients

---

## Test Architecture

### Test Flow

1. **Setup Phase** (10-15 seconds)
   - Start CommServer
   - Initialize three peer instances (Alice, Bob, Charlie)
   - Establish P2P connections (Alice↔Bob, Alice↔Charlie)

2. **Group Distribution Test** (5-10 seconds)
   - Alice creates group object with all three as members
   - Alice creates attestation certificate
   - Alice grants access rights
   - Wait for CHUM to sync to Bob and Charlie
   - Verify all three have the group object

3. **Group Chat Test** (5-10 seconds)
   - Alice creates topic for group
   - All three create channels
   - Charlie sends test message
   - Wait for CHUM to sync message
   - Verify Alice and Bob received message

4. **Cleanup Phase** (1-2 seconds)
   - Shutdown all peer instances
   - Stop CommServer
   - Remove temporary storage directories

### Network Topology

```
           CommServer (localhost:26001)
                   |
     +-------------+-------------+
     |             |             |
   Alice         Bob         Charlie
  (26002)       (26003)       (26004)
     |             |             |
     +-------------+             |
           P2P                   |
     +---------------------------+
                P2P
```

---

## Troubleshooting

### Test Hangs or Times Out

**Symptoms**: Test appears stuck, no progress for 30+ seconds

**Possible causes**:
1. CommServer failed to start (port conflict)
2. CHUM synchronization not occurring
3. Object filter blocking all objects
4. Connection establishment failed

**Debug steps**:
```bash
# Check if port is available
lsof -i :26001

# Run with debug logging (if implemented)
DEBUG=* node test/integration/test-group-chat-attestation.js

# Check temporary storage was created
ls -la /tmp/test-group-chat-attestation-*
```

### Test Fails on Group Distribution

**Symptoms**: Bob or Charlie don't receive group object

**Possible causes**:
1. Access rights not granted correctly
2. Certificate validation failing
3. Connections not established before group creation
4. Object filter rejecting group

**Debug steps**:
1. Verify connections established: Check "connection established" log messages
2. Verify certificate created: Check "AffirmationCertificate created" log
3. Verify access granted: Check access grant operations in logs

### Test Fails on Group Chat

**Symptoms**: Messages not received by all peers

**Possible causes**:
1. Channels not created by all peers
2. Topic not synced to all peers
3. Message access rights not granted
4. Insufficient wait time for CHUM sync

**Debug steps**:
1. Verify all three channels created: Check channel creation logs
2. Verify topic synced: Check topic sync logs
3. Increase wait timeout: Modify wait time in test (if configurable)

### Cleanup Errors

**Symptoms**: "ENOTEMPTY" or "Permission denied" during cleanup

**Possible causes**:
1. Peer instances not fully shutdown
2. Storage files still open
3. Insufficient permissions

**Solutions**:
```bash
# Manual cleanup (if test cleanup failed)
rm -rf /tmp/test-group-chat-attestation-*

# Check for zombie processes
ps aux | grep node
```

---

## Configuration

### Port Configuration

Default ports (can be modified in test file):
- CommServer: 26001
- Alice: 26002
- Bob: 26003
- Charlie: 26004

### Timeout Configuration

Default timeouts (can be modified in test file):
- Connection establishment: 10 seconds
- Group synchronization: 15 seconds
- Message synchronization: 10 seconds
- Total test timeout: 60 seconds

### Storage Configuration

Default storage location:
```
/tmp/test-group-chat-attestation-{timestamp}/
  ├── alice/
  ├── bob/
  └── charlie/
```

---

## Integration with CI/CD

### GitHub Actions Example

```yaml
name: Group Chat Attestation Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm install
      - run: npm run build
      - run: node test/integration/test-group-chat-attestation.js
```

### Exit Codes

- `0`: All tests passed
- `1`: One or more tests failed
- `2`: Test error (exception, timeout, etc.)

---

## Performance Benchmarks

Expected performance on standard development machine:

| Phase | Expected Duration | Maximum Duration |
|-------|------------------|------------------|
| Setup | 5-10 seconds | 15 seconds |
| Group Distribution | 3-8 seconds | 15 seconds |
| Group Chat | 3-8 seconds | 15 seconds |
| Cleanup | 1-2 seconds | 5 seconds |
| **Total** | **15-25 seconds** | **60 seconds** |

---

## Related Documentation

- Feature Specification: [spec.md](spec.md)
- Implementation Plan: [plan.md](plan.md)
- Research Findings: [research.md](research.md)
- Data Model: [data-model.md](data-model.md)

---

## Support

If the test consistently fails or you encounter issues:

1. Check existing test patterns: `test-group-chat.js`, `test-group-chat-instance.js`
2. Verify all dependencies are up to date: `npm install`
3. Ensure build artifacts are current: `npm run build`
4. Review CommServer documentation: `lama.app.old/docs/CommServerImplementation.md`
5. Check for conflicting processes on ports 26001-26004
