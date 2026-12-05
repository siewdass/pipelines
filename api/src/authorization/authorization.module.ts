import { Module } from '@nestjs/common'
import { SourceGuard } from './source.guard'
import { ProjectModule } from '../project/project.module'

@Module({
	imports: [ ProjectModule ],
	controllers: [],
	providers: [ SourceGuard ],
	exports: [ SourceGuard ]
})
export class AuthorizationModule {}