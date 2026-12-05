import { Module } from '@nestjs/common'
import { MongooseModule } from '@nestjs/mongoose'
import { Account, AccountSchema } from './account.schema'
import { AccountController } from './account.controller'

@Module({
	imports: [
		MongooseModule.forFeature(
			[{ name: Account.name, schema: AccountSchema }],
			'default',
		),
	],
	controllers: [AccountController],
})
export class AccountModule {}
