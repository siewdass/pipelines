import {
	WebSocketGateway,
	WebSocketServer,
	OnGatewayConnection,
	OnGatewayDisconnect,
	SubscribeMessage,
	MessageBody,
	ConnectedSocket,
} from '@nestjs/websockets'
import { Server, Socket } from 'socket.io'
import { Logger } from '@nestjs/common'
import * as jwt from 'jsonwebtoken'
import { RealtimeService } from './realtime.service'
import { ProjectService } from '../project/project.service'

@WebSocketGateway({
	cors: {
		origin: '*',
		methods: [ 'GET', 'POST' ],
		credentials: true,
	},
	transports: [ 'polling' ],
	allowEIO3: true,
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
	@WebSocketServer()
	server: Server

	private logger: Logger = new Logger('RealtimeGateway')

	constructor(
		private readonly realtimeService: RealtimeService,
		private readonly projectService: ProjectService
	) {}

	private readonly protectedSources = [ 'user', 'users', 'role', 'roles', 'permission', 'permissions', 'schemas', 'configs', 'prompts' ]

	// JWT Secrets from environment
	private readonly projectSecret = process.env.PROJECT_JWT_SECRET || 'dev-project-secret'
	private readonly userSecret = process.env.USER_JWT_SECRET || 'dev-user-secret'

	/**
	 * Handle incoming connections and validate dual-token JWTs.
	 * Assigns the client to project and user rooms.
	 */
	async handleConnection(client: Socket) {
		const { projectToken, userToken } = client.handshake.auth

		if (!projectToken) {
			this.logger.error('No projectToken provided. Disconnecting.')
			client.disconnect()
			return
		}

		try {
			// 1. Validate mandatory Project Token
			let projectId: string
			try {
				const projectPayload = jwt.verify(projectToken, this.projectSecret) as { id?: string; projectId?: string }
				const projectIdFromToken = projectPayload.id || projectPayload.projectId
				if (!projectIdFromToken) throw new Error('Missing project id in token payload')
				projectId = projectIdFromToken
			} catch {
				this.logger.warn('[REALTIME] Invalid or expired project token. Disconnecting.')
				client.disconnect()
				return
			}

			// Store metadata in socket
			client.data.projectId = projectId

			// Join base project room (for shared updates/broadcasts)
			client.join(`project:${projectId}`)

			// 2. Validate optional User Token
			if (userToken) {
				try {
					const userPayload: any = jwt.verify(userToken, this.userSecret)
					const userId = userPayload.id
					
					client.data.userId = userId

					// Join personal room (for direct messages/notifications)
					client.join(`user:${userId}`)
					this.logger.log(`User ${userId} identified and joined private room.`)
				} catch (err) {
					this.logger.warn('Invalid userToken. Connecting as anonymous.')
				}
			}

			this.logger.log(`Client ${client.id} connected to project ${projectId}`)

		} catch (error) {
			this.logger.error(`Connection failed: ${error.message}`)
			client.disconnect()
		}
	}

	handleDisconnect(client: Socket) {
		this.logger.log(`Client disconnected: ${client.id}`)
	}

	/**
	 * 1. Subscribe (Join a Room)
	 * Assigns the client to a dynamic room based on source and options.
	 */
	@SubscribeMessage('subscribe')
	async handleSubscribe(
		@ConnectedSocket() client: Socket,
		@MessageBody() data: { channel: string; source?: string }
	) {
		const { channel, source } = data ?? ({} as { channel: string; source?: string })
		if (typeof channel !== 'string' || !channel) return
		if (source !== undefined && (typeof source !== 'string' || !source)) return
		if (source && this.protectedSources.includes(source.toLowerCase())) {
			this.logger.warn(`Client ${client.id} blocked from subscribing to protected source: ${source}`)
			return
		}

		// Example: room:chat:general or room:fleet:camion_1
		const roomName = this.realtimeService.buildRoomName(source, channel)
		client.join(roomName)

		if (source) {
			try {
				// Inmediatamente enviamos la data histórica a este cliente específico (no a la sala entera)
				const projectId = client.data.projectId
				const { db } = await this.projectService.getProjectContext(projectId)
				const recentData = await this.realtimeService.fetchRecent(db, source, roomName)
				if (recentData && recentData.length > 0) {
					client.emit(source, recentData)
				}
			} catch (err) {
				this.logger.error(`Error fetching recent data for subscription: ${err.message}`)
			}
		}

		this.logger.log(`Client ${client.id} subscribed to ${roomName}`)
	}

	/**
	 * 2. Unsubscribe (Leave a Room)
	 */
	@SubscribeMessage('unsubscribe')
	handleUnsubscribe(
		@ConnectedSocket() client: Socket,
		@MessageBody() data: { channel: string; source?: string }
	) {
		const { channel, source } = data ?? ({} as { channel: string; source?: string })
		if (typeof channel !== 'string' || !channel) return
		if (source !== undefined && (typeof source !== 'string' || !source)) return
		const roomName = this.realtimeService.buildRoomName(source, channel)
		client.leave(roomName)
		this.logger.log(`Client ${client.id} unsubscribed from ${roomName}`)
	}

	/**
	 * 3. Publish (Direct Messaging / Events)
	 * Routes messages based on channel and (optional) source.
	 */
	@SubscribeMessage('publish')
	async handlePublish(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: { channel: string; input: any; source?: string }
	) {
		const { channel, input, source } = payload ?? ({} as { channel: string; input: any; source?: string })

		if (typeof channel !== 'string' || !channel) return
		if (source !== undefined && (typeof source !== 'string' || !source)) return
		if (!input || typeof input !== 'object' || Array.isArray(input)) return

		if (source && this.protectedSources.includes(source.toLowerCase())) {
			this.logger.warn(`Client ${client.id} blocked from publishing to protected source: ${source}`)
			return
		}

		const projectId = client.data.projectId
		const userId = client.data.userId

		// 1. Determinar el destino / Sala
		const roomName = this.realtimeService.buildRoomName(source, channel)

		// 2. Persistencia solo si hay 'source'
		let persistedData = input
		if (source) {
			try {
				const { db } = await this.projectService.getProjectContext(projectId)
				persistedData = await this.realtimeService.saveAndPrune(db, source, roomName, input, userId) 
			} catch (err) {
				this.logger.error(`Could not connect to project database: ${err.message}`)
			}
		}

		// 3. Emisión (Usa source como evento, o el canal si es efímero)
		const eventName = source || channel
		this.server.to(roomName).emit(eventName, persistedData)
		this.logger.log(`Client ${client.id} published to ${roomName}`)
	}

	/**
	 * 4. Refresh Signal (High-speed invalidation)
	 * Lightweight event that broadcasts a refresh signal to the entire project.
	 */
	@SubscribeMessage('refresh')
	handleRefresh(@ConnectedSocket() client: Socket, @MessageBody() source: string) {
		if (typeof source !== 'string' || !source) return
		const projectId = client.data.projectId
		this.server.to(`project:${projectId}`).emit(`refresh:${source}`)
		this.logger.log(`Project-wide refresh signal for source: ${source}`)
	}

}
