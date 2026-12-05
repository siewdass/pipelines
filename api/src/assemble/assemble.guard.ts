import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { Request } from 'express'
import { Project } from '../project/project.schema'

/**
 * Ensures the projectId provided in the route or body belongs to the
 * authenticated account before any assemble operation is executed.
 */
@Injectable()
export class AssembleOwnershipGuard implements CanActivate {
	constructor(
		@InjectModel(Project.name, 'default') private readonly projectModel: Model<Project>
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest<Request & { accountId?: string }>()
		const projectId = request.params?.projectId || (request.body?.projectId as string)

		if (!request.accountId || !projectId) {
			throw new ForbiddenException('Missing account or project context')
		}

		const owned = await this.projectModel.findOne({ _id: projectId, accountId: request.accountId }).select('_id').lean().exec()
		if (!owned) {
			throw new ForbiddenException('Project does not belong to this account')
		}

		return true
	}
}
