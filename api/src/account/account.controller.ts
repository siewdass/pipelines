import { Controller, Get, Patch, Body, Req, UseGuards, NotFoundException, BadRequestException } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import * as mongoose from 'mongoose'
import * as bcrypt from 'bcrypt'
import { Request } from 'express'
import { Account } from './account.schema'
import { UpdateAccountDto } from './account.dto'
import { AccountAuthGuard } from '../authorization/account.guard'

@Controller('account')
@UseGuards(AccountAuthGuard)
export class AccountController {
	constructor(
		@InjectModel(Account.name, 'default') private readonly accountModel: Model<Account & mongoose.Document>,
	) {}

	@Get('me')
	async getProfile(@Req() req: Request & { accountId: string }) {
		const account = await this.accountModel.findById(req.accountId).lean().exec()
		if (!account) throw new NotFoundException('account not found')
		return {
			id: account._id,
			email: account.email,
			name: account.name,
		}
	}

	@Patch('me')
	async updateProfile(@Req() req: Request & { accountId: string }, @Body() body: UpdateAccountDto) {
		const update: Record<string, string> = {}
		if (body.name !== undefined) update.name = body.name
		if (body.email !== undefined) {
			const existing = await this.accountModel.findOne({ email: body.email, _id: { $ne: req.accountId } }).lean().exec()
			if (existing) throw new BadRequestException('email already in use')
			update.email = body.email
		}
		if (body.password !== undefined) {
			update.password = await bcrypt.hash(body.password, 10)
		}

		const account = await this.accountModel.findByIdAndUpdate(
			req.accountId,
			{ $set: update },
			{ new: true }
		).lean().exec()

		if (!account) throw new NotFoundException('account not found')
		return {
			id: account._id,
			email: account.email,
			name: account.name,
			message: 'Account updated successfully',
		}
	}
}
