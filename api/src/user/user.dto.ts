import { IsEmail, IsOptional, IsString, IsArray } from 'class-validator'

export class CreateUserDto {
	@IsEmail()
	email!: string

	@IsOptional()
	@IsString()
	name?: string

	@IsOptional()
	@IsString()
	password?: string

	@IsOptional()
	@IsArray()
	@IsString({ each: true })
	roles?: string[]
}

export class UpdateUserDto {
	@IsOptional()
	@IsEmail()
	email?: string

	@IsOptional()
	@IsString()
	password?: string

	@IsOptional()
	@IsString()
	name?: string

	@IsOptional()
	@IsArray()
	@IsString({ each: true })
	roles?: string[]
}
