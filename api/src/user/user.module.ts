import { Module } from '@nestjs/common'
import { ProjectModule } from '../project/project.module'
import { UserController } from './user.controller'

@Module({
	imports: [ ProjectModule ],
	controllers: [ UserController ],
	providers: [],
})
export class UserModule {}