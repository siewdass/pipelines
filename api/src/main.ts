import { NestFactory } from '@nestjs/core'
import { MainModule } from './main.module'
import { ValidationPipe, ConsoleLogger } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

async function bootstrap() {
	const isProd = process.env.NODE_ENV === 'production'
	const logger = new ConsoleLogger({
		prefix: 'PIPELINES',
		colors: !isProd,
		json: isProd,
	})
	if (!process.env.USER_JWT_SECRET || !process.env.ACCOUNT_JWT_SECRET || !process.env.PROJECT_JWT_SECRET) {
		if (isProd) {
			throw new Error('Missing required JWT secrets (USER_JWT_SECRET, ACCOUNT_JWT_SECRET, PROJECT_JWT_SECRET) in production')
		}
		logger.warn('JWT secrets are using development defaults. Set USER_JWT_SECRET, ACCOUNT_JWT_SECRET and PROJECT_JWT_SECRET before deploying.')
	}

	const corsOrigins = process.env.CORS_ORIGINS
		? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
		: (isProd ? false : '*')

	const app = await NestFactory.create(MainModule, { logger })
	app.enableCors({
		origin: corsOrigins,
		methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
		preflightContinue: false,
		optionsSuccessStatus: 204,
	})

	// Basic in-memory rate limiting for public authentication endpoints
	const authHits = new Map<string, { count: number; resetAt: number }>()
	app.use('/authentication', (req: any, res: any, next: () => void) => {
		const ip = req.ip || req.socket?.remoteAddress || 'unknown'
		const now = Date.now()
		const entry = authHits.get(ip)
		if (!entry || now > entry.resetAt) {
			authHits.set(ip, { count: 1, resetAt: now + 60_000 })
			return next()
		}
		if (entry.count >= 30) {
			return res.status(429).json({ statusCode: 429, message: 'Too many requests, please try again later.' })
		}
		entry.count += 1
		return next()
	})

	app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))

	const config = new DocumentBuilder()
		.setTitle('Pipelines API')
		.setDescription('API documentation')
		.setVersion('1.0')
		.build()

	const document = SwaggerModule.createDocument(app, config)
	SwaggerModule.setup('docs', app, document)

	await app.listen(process.env.PORT ? Number(process.env.PORT) : 8000)
}

bootstrap()