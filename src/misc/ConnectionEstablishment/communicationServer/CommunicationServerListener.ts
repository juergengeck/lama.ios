import CommunicationServerConnection_Client from './CommunicationServerConnection_Client.js';
import {createMessageBus} from '@refinio/one.core/lib/message-bus.js';
import {OEvent} from '../../OEvent.js';
import type Connection from '../../Connection/Connection.js';
import {hexToUint8Array} from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';
import type {CryptoApi} from '@refinio/one.core/lib/crypto/CryptoApi.js';
import {ensurePublicKey} from '@refinio/one.core/lib/crypto/encryption.js';

const MessageBus = createMessageBus('CommunicationServerListener');

/**
 * State of the communication server listener.
 */
export enum CommunicationServerListenerState {
    NotListening,
    Connecting,
    Listening
}

/**
 * Class Listens for connections through a communication server.
 *
 * So the purpose of this class is almost the same as that of the websocket server, except
 * that is doesn't accept connections directly, but through a comm-server.
 */
class CommunicationServerListener {
    /**
     * Event is emitted after a connection between two instances has been established.
     */
    public onConnection = new OEvent<(connection: Connection) => void>();

    /**
     * Event is emitted when the state of the connector changes. The listener handler
     * will be called in order to have access from outside to the errors that occur on
     * the websocket level.
     */
    public onStateChange = new OEvent<
        (
            newState: CommunicationServerListenerState,
            oldState: CommunicationServerListenerState,
            reason?: string
        ) => void
    >();

    public state: CommunicationServerListenerState; // Current connection state.
    private readonly cryptoApi: CryptoApi;
    private readonly reconnectTimeout: number; // Reconnect timeout when comm server is not reachable
    private readonly spareConnectionLimit: number; // Maximum number of simultaneously open spare connections
    private spareConnections: CommunicationServerConnection_Client[]; // List of opened web socket which have no partner for moment.
    private spareConnectionScheduled: boolean; // Stores whether a new spare connection is scheduled with a delay (after an error happened)
    private running: boolean; // Stores whether the listener is currently running
    private delayScheduleTimeoutHandle: ReturnType<typeof setTimeout> | null = null; // This is the timer handle that opens a spare connection after a delay

    /**
     * Create a new communication server listener.
     *
     * @param cryptoApi - The crypto api to use for encryption.
     * @param spareConnectionLimit - The maximum number of spare connections to keep open.
     * @param reconnectTimeout - The timeout to wait before reconnecting after an error.
     */
    constructor(cryptoApi: CryptoApi, spareConnectionLimit: number, reconnectTimeout = 5000) {
        this.state = CommunicationServerListenerState.NotListening;
        this.cryptoApi = cryptoApi;
        this.spareConnectionLimit = spareConnectionLimit;
        this.reconnectTimeout = reconnectTimeout;
        this.spareConnections = [];
        this.spareConnectionScheduled = false;
        this.running = false;
    }

    /**
     * Start listening for connections.
     *
     * @param server - The url of the communication server.
     */
    public start(server: string): void {
        if (this.running) {
            throw new Error('Already running.');
        }
        this.running = true;

        // Schedule spare connections
        for (let i = 0; i < this.spareConnectionLimit; ++i) {
            this.scheduleSpareConnection(server);
        }
    }

    /**
     * Stop listening for connections.
     */
    public stop(): void {
        if (!this.running) {
            throw new Error('Not running.');
        }
        this.running = false;

        // Close spare connections
        for (const connection of this.spareConnections) {
            if (connection.webSocket.readyState === WebSocket.OPEN) {
                connection.close();
            }
        }
        this.spareConnections = [];

        // Clear timeout
        if (this.delayScheduleTimeoutHandle) {
            clearTimeout(this.delayScheduleTimeoutHandle);
            this.delayScheduleTimeoutHandle = null;
        }

        // Reset state
        this.spareConnectionScheduled = false;
        this.changeCurrentState(CommunicationServerListenerState.NotListening);
    }

    /**
     * Schedule a new spare connection.
     *
     * @param server - The url of the communication server.
     * @param delayed - Whether to delay the connection attempt.
     */
    private scheduleSpareConnection(server: string, delayed: boolean = false): void {
        if (!this.running) {
            return;
        }

        if (this.spareConnectionScheduled) {
            return;
        }

        if (this.spareConnections.length >= this.spareConnectionLimit) {
            return;
        }

        this.spareConnectionScheduled = true;

        const handoverConnection = (
            connection: CommunicationServerConnection_Client | null,
            err?: Error
        ) => {
            if (!this.running) {
                if (connection) {
                    if (connection.webSocket.readyState === WebSocket.OPEN) {
                        connection.close();
                    }
                }
                return;
            }

            this.spareConnectionScheduled = false;

            if (err) {
                MessageBus.send('log', `Error establishing connection: ${err}`);
                this.delayScheduleTimeoutHandle = setTimeout(() => {
                    this.delayScheduleTimeoutHandle = null;
                    this.scheduleSpareConnection(server, true);
                }, this.reconnectTimeout);
                return;
            }

            if (connection) {
                this.addSpareConnection(connection);
                this.scheduleSpareConnection(server);
            }
        };

        if (delayed) {
            this.changeCurrentState(CommunicationServerListenerState.Connecting);
        }

        CommunicationServerListener.establishListeningConnection(
            server,
            this.cryptoApi,
            handoverConnection
        ).catch(err => {
            MessageBus.send('log', `Error establishing connection: ${err}`);
            handoverConnection(null, err);
        });
    }

    /**
     * Add a spare connection to the list.
     *
     * @param connection - The connection to add.
     */
    private addSpareConnection(connection: CommunicationServerConnection_Client): void {
        this.spareConnections.push(connection);
        this.updateState();
    }

    /**
     * Remove a spare connection from the list.
     *
     * @param connection - The connection to remove.
     */
    private removeSpareConnection(connection: CommunicationServerConnection_Client): void {
        this.spareConnections = this.spareConnections.filter(elem => elem !== connection);
        this.updateState();
    }

    /**
     * Update the state based on the number of spare connections.
     */
    private updateState(): void {
        if (this.spareConnections.length > 0) {
            this.changeCurrentState(CommunicationServerListenerState.Listening);
        } else {
            this.changeCurrentState(CommunicationServerListenerState.Connecting);
        }
    }

    /**
     * Change the current state and emit the state change event.
     *
     * @param newState - The new state.
     * @param reason - The reason for the state change.
     */
    private changeCurrentState(newState: CommunicationServerListenerState, reason?: string): void {
        const oldState = this.state;
        this.state = newState;

        if (this.onStateChange.listenerCount() > 0 && newState !== oldState) {
            try {
                this.onStateChange.emit(newState, oldState, reason);
            } catch (e) {
                MessageBus.send('log', `Error calling onStateChange handler: ${e}`);
            }
        }
    }

    /**
     * Establish a listening connection to the communication server.
     *
     * @param server - The url of the communication server.
     * @param cryptoApi - The crypto api to use for encryption.
     * @param onConnect - Callback to be called when the connection is established.
     * @returns The established connection.
     */
    private static async establishListeningConnection(
        server: string,
        cryptoApi: CryptoApi,
        onConnect: (ws: CommunicationServerConnection_Client | null, err?: Error) => void
    ): Promise<CommunicationServerConnection_Client> {
        MessageBus.send('debug', `establishConnection(${server})`);

        // Open websocket to communication server
        const connection = new CommunicationServerConnection_Client(server);
        await connection.connection.waitForOpen(); // not so nice to do it on webSocketPB

        // Phase 1: Register and authenticate the connection
        try {
            // Step1: Register at comm server
            MessageBus.send('debug', `${connection.id}: Step 1: Send 'register' message`);
            await connection.sendRegisterMessage(cryptoApi.publicEncryptionKey);

            // Step2: Wait for authentication request of comm-server and check parameters
            MessageBus.send('debug', `${connection.id}: Step 2: Wait for authentication_request`);
            const authRequest = await connection.waitForMessage('authentication_request');
            const authRequestPublicKey = ensurePublicKey(hexToUint8Array(authRequest.publicKey));

            // Step3: Send authentication response
            MessageBus.send(
                'debug',
                `${connection.id}: Step 3: Send authentication_response message`
            );
            const decryptedChallenge = cryptoApi.decryptWithEmbeddedNonce(
                hexToUint8Array(authRequest.challenge),
                authRequestPublicKey
            );
            for (let i = 0; i < decryptedChallenge.length; ++i) {
                decryptedChallenge[i] = ~decryptedChallenge[i];
            }
            const response = cryptoApi.encryptAndEmbedNonce(
                decryptedChallenge,
                authRequestPublicKey
            );
            await connection.sendAuthenticationResponseMessage(response);

            // Step4: Wait for authentication success message
            MessageBus.send(
                'debug',
                `${connection.id}: Step 4: Wait for authentication_success message`
            );
            const authSuccess = await connection.waitForMessage('authentication_success');

            // Log external IP/port if available
            if (authSuccess.clientIp || authSuccess.clientPort) {
                MessageBus.send(
                    'log',
                    `${connection.id}: External connection info - IP: ${authSuccess.clientIp || 'unknown'}, Port: ${authSuccess.clientPort || 'unknown'}`
                );
            }

            // Step 5: Start answering the ping messages (todo check the pongTimeout again)
            connection.startPingPong(authSuccess.pingInterval, 2000);
        } catch (e) {
            // If an error happened, close the websocket
            connection.close(e.toString());
            throw e;
        }

        // Phase 2: Listen for connection while ping / ponging the server
        // Step 5: Wait for connection
        MessageBus.send('debug', `${connection.id}: Step 5: Wait for connection_handover message`);
        connection
            .waitForMessage('connection_handover')
            .then(() => {
                MessageBus.send('debug', `${connection.id}: Received connection_handover message`);
                connection.stopPingPong();
                onConnect(connection);
            })
            .catch((err: Error) => {
                connection.stopPingPong();
                onConnect(connection, err);
            });

        // This returns the connection directly after Phase 1, not after Phase 2 completed.
        return connection;
    }
}

export default CommunicationServerListener;
