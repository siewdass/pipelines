import { Controller, Post, Patch, Get, Body, HttpException, HttpStatus, Req, UseGuards, Logger } from '@nestjs/common'
import { Request } from 'express'
import * as bcrypt from 'bcrypt'
import * as jwt from 'jsonwebtoken'
import { ProjectService } from '../project/project.service'
import { User, UserSchema } from '../user/user.schema'
import { Account, AccountSchema } from '../account/account.schema'
import { CreateAccountDto } from '../account/account.dto'
import { AuthenticationService } from './authentication.service'
import {
	RegisterRequestDto,
	RegisterResponseDto,
	LoginRequestDto,
	LoginResponseDto,
	RecoverRequestDto,
	RecoverResponseDto,
	ResetRequestDto,
	ResetResponseDto,
} from './authentication.dto'
import { Role, RoleSchema } from '../user/role.schema'
import { Permission, PermissionSchema } from '../user/permission.schema'
import { ProjectGuard } from '../project/project.guard'
import { UserAuthGuard } from '../authorization/user.guard'

@Controller('authentication')
export class AuthenticationController {
	private readonly logger = new Logger(AuthenticationController.name)

	constructor(
		private readonly projectService: ProjectService,
		private readonly authService: AuthenticationService,
	) {}

	private async getAccountModel() {
		return await this.projectService.getProjectModel('default', AccountSchema, Account.name)
	}

	@Post('signup')
	@UseGuards(ProjectGuard)
	async register(@Req() req: Request & { projectId: string }, @Body() { email, password, name }: RegisterRequestDto): Promise<RegisterResponseDto> {
		const projectId = req.projectId
		this.logger.log(`User registration attempt: ${email} (Project: ${projectId})`)
		const userModel = await this.projectService.getProjectModel(projectId, UserSchema, User.name)
		const existingUser = await userModel.findOne({ email }).lean().exec()
		if (existingUser) throw new HttpException('User already exists', HttpStatus.CONFLICT)
		const newUser = new userModel({ email, password: await bcrypt.hash(password, 10), name })
		await newUser.save()
		this.logger.log(`User registered successfully: ${newUser._id}`)
		return { success: true, message: 'Register success' }
	}

	@Post('signin')
	@UseGuards(ProjectGuard)
	async login(@Req() req: Request & { projectId: string }, @Body() { email, password }: LoginRequestDto): Promise<LoginResponseDto & { user: any }> {
		const projectId = req.projectId
		this.logger.log(`User login attempt: ${email}`)
		const userModel = await this.projectService.getProjectModel(projectId, UserSchema, User.name)
		const foundUser = (await this.authService.validateUser(userModel, email, password)) as any
		const token = this.authService.generateToken({ id: foundUser._id, email: foundUser.email }, 'user')
		this.logger.log(`User login success: ${foundUser._id}`)

		// Fetch and Flatten Permissions
		const permissions = await this.getUserPermissions(projectId, foundUser.roles || [])

		return { 
			success: true, 
			message: 'Login success', 
			token,
			user: {
				id: foundUser._id,
				email: foundUser.email,
				name: foundUser.name,
				permissions
			}
		}
	}

	// Restores the session from the user token after a page reload
	@Get('me')
	@UseGuards(ProjectGuard, UserAuthGuard)
	async me(@Req() req: Request & { projectId: string; userId?: string }): Promise<LoginResponseDto> {
		if (!req.userId) throw new HttpException('User token is missing', HttpStatus.UNAUTHORIZED)

		const userModel = await this.projectService.getProjectModel(req.projectId, UserSchema, User.name)
		const found = await userModel.findById(req.userId).select('-password').lean().exec()
		if (!found) throw new HttpException('User not found', HttpStatus.NOT_FOUND)

		const permissions = await this.getUserPermissions(req.projectId, found.roles || [])
		return {
			success: true,
			message: 'Session restored',
			user: {
				id: found._id,
				email: found.email,
				name: found.name,
				permissions
			}
		}
	}

	private async getUserPermissions(projectId: string, roleIds: string[]) {
		const roleModel = await this.projectService.getProjectModel(projectId, RoleSchema, Role.name)
		const permissionModel = await this.projectService.getProjectModel(projectId, PermissionSchema, Permission.name)
		
		const roles = await roleModel.find({ _id: { $in: roleIds } }).lean().exec()
		const permissionIds = roles.flatMap((r: any) => r.permissions || [])
		
		const permissionDocs = await permissionModel.find({ _id: { $in: permissionIds } }).lean().exec()
		
		const flattenMap: Record<string, { read: boolean, write: boolean }> = {}
		
		for (const p of permissionDocs as any[]) {
			for (const res of p.resources || []) {
				if (!flattenMap[res]) flattenMap[res] = { read: false, write: false }
				if (p.read) flattenMap[res].read = true
				if (p.write) flattenMap[res].write = true
			}
		}
		
		return flattenMap
	}

	@Post('recover')
	@UseGuards(ProjectGuard)
	async recover(@Req() req: Request & { projectId: string }, @Body() body: RecoverRequestDto): Promise<RecoverResponseDto> {
		const userModel = await this.projectService.getProjectModel(req.projectId, UserSchema, User.name)
		const user = await userModel.findOne({ email: body.email }).lean().exec()

		if (user) {
			const secret = process.env.USER_JWT_SECRET || 'dev-user-secret'
			const resetToken = jwt.sign(
				{ userId: user._id, projectId: req.projectId, purpose: 'password-reset' },
				secret,
				{ expiresIn: '1h' }
			)
			// TODO: dispatch email using project email-settings when SMTP/provider transport is configured
			void resetToken
		}

		return { success: true, message: 'If the email exists, a recovery link has been sent' }
	}

	@Patch('save')
	@UseGuards(ProjectGuard)
	async save(@Req() req: Request & { projectId: string }, @Body() body: ResetRequestDto): Promise<ResetResponseDto> {
		return this.reset(req, body)
	}

	@Post('reset')
	@UseGuards(ProjectGuard)
	async reset(@Req() req: Request & { projectId: string }, @Body() body: ResetRequestDto): Promise<ResetResponseDto> {
		const secret = process.env.USER_JWT_SECRET || 'dev-user-secret'
		let payload: { userId?: string; projectId?: string; purpose?: string }
		try {
			payload = jwt.verify(body.token, secret) as { userId?: string; projectId?: string; purpose?: string }
		} catch {
			throw new HttpException('Invalid or expired reset token', HttpStatus.BAD_REQUEST)
		}

		if (payload.purpose !== 'password-reset' || payload.projectId !== req.projectId || !payload.userId) {
			throw new HttpException('Invalid reset token', HttpStatus.BAD_REQUEST)
		}

		const userModel = await this.projectService.getProjectModel(req.projectId, UserSchema, User.name)
		const hashedPassword = await bcrypt.hash(body.newPassword, 10)
		const updated = await userModel.findByIdAndUpdate(
			payload.userId,
			{ $set: { password: hashedPassword } },
			{ new: true }
		).lean().exec()

		if (!updated) throw new HttpException('User not found', HttpStatus.NOT_FOUND)
		return { success: true, message: 'Password reset successfully' }
	}

	@Post('account/register')
	async accountRegister(@Body() { email, password, name }: CreateAccountDto): Promise<RegisterResponseDto> {
		try {
			const accountModel = await this.getAccountModel()
			const found = await accountModel.findOne({ email }).lean().exec()
			if (found) throw new HttpException('Account already exists', HttpStatus.CONFLICT)
			const rounds = 10
			const hashed = await bcrypt.hash(password, rounds)
			const created = new accountModel({ email, password: hashed, name })
			await created.save()
			this.logger.log(`Account registered successfully: ${email}`)
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : String(err ?? 'Unknown')
			this.logger.error(`Account Register Error: ${message}`)
			throw new HttpException(message, HttpStatus.BAD_REQUEST)
		}
		return { success: true, message: 'Register success' }
	}

	@Post('account/login')
	async accountLogin(@Body() { email, password }: LoginRequestDto): Promise<LoginResponseDto> {
		let token
		try {
			const accountModel = await this.getAccountModel()
			const found = await accountModel.findOne({ email }).exec()
			if (!found) throw new HttpException('Invalid credentials', HttpStatus.UNAUTHORIZED)
			const match = await bcrypt.compare(password, found.password)
			if (!match) throw new HttpException('Invalid credentials', HttpStatus.UNAUTHORIZED)
			token = this.authService.generateToken({ id: found._id, email: found.email }, 'account')
			this.logger.log(`Account login success: ${email}`)
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : String(err ?? 'Unknown')
			this.logger.error(`Account Login Error: ${message}`)
			throw new HttpException(message, HttpStatus.BAD_REQUEST)
		}
		return { success: true, message: 'Login success', token }
	}
}