import { Injectable, CanActivate, ExecutionContext, ForbiddenException, Logger } from '@nestjs/common'
import { Request } from 'express'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import * as jwt from 'jsonwebtoken'
import { Origin } from '../project/origin.schema'

@Injectable()
export class ServeGuard implements CanActivate {
	private readonly logger = new Logger(ServeGuard.name)

	constructor(
		@InjectModel(Origin.name, 'default') private readonly originModel: Model<Origin>
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest<Request & { projectId?: string }>()

		const requestedProjectToken = request.query['project-id'] as string

		if (!requestedProjectToken) {
			this.logger.warn('Missing project-id query parameter')
			throw new ForbiddenException('Missing project-id query parameter')
		}

		let decodedProjectId: string
		try {
			const secret = process.env.PROJECT_JWT_SECRET || 'dev-project-secret'
			const payload = jwt.verify(requestedProjectToken, secret) as { id?: string; projectId?: string }
			const projectIdFromToken = payload.id || payload.projectId
			if (!projectIdFromToken) throw new Error('Missing project id in token payload')
			decodedProjectId = projectIdFromToken
		} catch {
			this.logger.warn('[SERVE GUARD] Invalid or expired project token')
			throw new ForbiddenException('Invalid or expired project token')
		}

		// Enforce registered origins only for requests carrying an explicit browser origin.
		// Requests without Origin/Referer (server-to-server clients) and opaque "null"
		// origins (local file:// pages) are allowed but logged.
		const rawOrigin = (request.headers.origin || request.headers.referer) as string | undefined
		if (rawOrigin === 'null') {
			this.logger.warn('[SERVE GUARD] Opaque origin (null) allowed for local development')
		} else if (rawOrigin) {
			let requestOrigin = rawOrigin
			try {
				requestOrigin = new URL(rawOrigin).origin
			} catch {
				// Keep the raw value when it is not a parseable URL
			}

			const originDoc = await this.originModel.findOne({ url: requestOrigin, projectId: decodedProjectId, status: 'active' }).exec()
			if (!originDoc) {
				this.logger.warn(`[SERVE GUARD] Origin ${requestOrigin} is not registered for project ${decodedProjectId}. Blocking.`)
				throw new ForbiddenException(`Origin ${requestOrigin} is not allowed for this project`)
			}
		} else {
			this.logger.warn('[SERVE GUARD] Request without Origin/Referer. Allowing non-browser client.')
		}

		// Inyectamos el ID encontrado al Request object para el controller
		request.projectId = decodedProjectId
		this.logger.log(`[SERVE GUARD] Request processed for Project ID: ${request.projectId}`)

		return true
	}
}
