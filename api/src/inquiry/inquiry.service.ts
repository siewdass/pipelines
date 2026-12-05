import { Injectable, Logger } from '@nestjs/common'
import { Db, Doc } from '../mutation/mutation.type'

@Injectable()
export class InquiryService {
	private readonly logger = new Logger(InquiryService.name)

	async upload(doc: Doc, nestedProjection: Doc, db: Db, source: string, options: Doc): Promise<void> {
		this.logger.log(`[INQUIRY] Starting upload for ${source}. ${`ParentId: ${doc._id || doc.id}`}`)
		for (const [ key, value ] of Object.entries(nestedProjection)) {
			if (!this.isRecord(value)) continue

			this.logger.log(`[INQUIRY] Processing nested key: ${key}`)
			// Initialize the field in the document if it's missing (needed for expansion)
			if (doc[key] === undefined) {
				this.logger.log(`[INQUIRY] Initializing key ${key} to null in doc`)
				doc[key] = null
			}

			const childCol = db.collection(key)
			const { projection: childProj, nested: childNested } = this.getProjection(value as Doc)
			const { filter, sort, limit, list } = this.getOptions(options, key)

			if (list) {
				if (list.bridge && typeof list.bridge === 'string') {
					const parentId = doc._id || doc.id
					const target = list.bridge
					const pivotCollection = `${source}_${target}`
					const pivotCol = db.collection(pivotCollection)

					this.logger.log(`[INQUIRY] Many-to-many: ${source} -> ${target} via ${pivotCollection}`)
					const collInfo = await db.listCollections({ name: pivotCollection }).toArray()
					if (collInfo.length === 0) {
						this.logger.log(`[INQUIRY] Pivot ${pivotCollection} missing`)
						doc[key] = []
						continue
					}

					const pivotDocs = await pivotCol.find({ [source]: parentId }).toArray()
					this.logger.log(`[INQUIRY] Found ${String(pivotDocs.length)} relations for ${parentId}`)
					const childIds = pivotDocs.map((p) => (p as Doc)[target]).filter(Boolean)
					let childDocs: unknown[] = []
					if (childIds.length) {
						const q: any = { _id: { $in: childIds } }
						let cursor = childCol.find(q, { projection: childProj }).sort(sort ?? {})
						if (list.limit) cursor = cursor.limit(list.limit)
						childDocs = await cursor.toArray()
						this.logger.log(`[INQUIRY] Fetched ${String(childDocs.length)} children from ${key}`)
					}

					for (const childDoc of childDocs) {
						delete (childDoc as Doc)[source]
						if (childNested) {
							await this.upload(childDoc as Doc, childNested as Doc, db, key, options)
						}
					}
					doc[key] = childDocs
				} else {
					this.logger.log(`[INQUIRY] One-to-many lookup for ${key}`)
					const q: any = { ...filter, [source]: doc._id || doc.id }
					let cursor = childCol.find(q, { projection: childProj }).sort(sort ?? {})
					if (list.limit) cursor = cursor.limit(list.limit)
					const childDocs = await cursor.toArray()

					for (const childDoc of childDocs) {
						delete (childDoc as Doc)[source]
						if (childNested) {
							await this.upload(childDoc as Doc, childNested as Doc, db, key, options)
						}
					}
					doc[key] = childDocs
				}
			} else {
				this.logger.log(`[INQUIRY] One-to-one lookup for ${key}`)
				const q: any = { ...filter, [source]: doc._id || doc.id }
				const childDoc = await childCol.findOne(q, { projection: childProj, sort: sort ?? {} })
				if (childDoc) {
					delete (childDoc as Doc)[source]
					if (childNested) {
						await this.upload(childDoc as Doc, childNested as Doc, db, key, options)
					}
					doc[key] = childDoc
				} else {
					doc[key] = null
				}
			}
		}
	}

	getProjection(output: Doc) {
		const projection: Record<string, number> = {}
		const nested: Record<string, unknown> = {}
		for (const key in output) {
			if (typeof output[key] === 'object' && output[key] !== null) {
				nested[key] = output[key]
				projection[key] = 1
			} else {
				projection[key] = output[key] as number
			}
		}
		return { projection, nested }
	}

	serialize(value: any): any {
		if (Array.isArray(value)) return value.map(v => this.serialize(v))
		if (value === null || typeof value !== 'object') return value
		if (value instanceof Date) return value.toISOString()

		const out: any = {}
		const keys = Object.keys(value)
		for (const k of keys) {
			const key = k === '_id' ? 'id' : k
			out[key] = this.serialize(value[k])
		}
		return out
	}

	getOptions(params: Record<string, any>, key: string = ''): { filter?: any; sort?: any; limit?: number; list?: { bridge?: string; limit?: number }; pagination?: { page: number; limit: number; total: number; pages: number } } {
		const out: any = { filter: {} }
		if (!params) return out

		if (!key) {
			if (params.filter) out.filter = this.buildFilter(params.filter)
			if (params.sort) out.sort = params.sort
			if (params.pagination) {
				out.pagination = {
					page: params.pagination.page || 1,
					limit: params.pagination.limit || 10,
					total: 0,
					pages: 0
				}
			}
			return out
		}

		if (!params[key]) return out
		const options = params[key]

		if (options.filter) out.filter = this.buildFilter(options.filter)
		if (options.sort) out.sort = options.sort
		if (options.limit) out.limit = options.limit
		if (options.list) {
			out.list = {
				bridge: options.list.bridge,
				limit: options.list.limit
			}
		}
		return out
	}

	/**
	 * Builds a Mongo filter from semantic operators (equal, phrase, range, contains),
	 * wildcard strings and value arrays. MongoDB operators are strictly rejected.
	 */
	private buildFilter(filter: Record<string, unknown>): Record<string, unknown> {
		const out: Record<string, unknown> = {}
		for (const [ fKey, fVal ] of Object.entries(filter ?? {})) {
			if (fKey.startsWith('$')) throw new Error('MongoDB operators are strictly prohibited in queries.')

			if (this.isRecord(fVal)) {
				const keys = Object.keys(fVal)
				for (const k of keys) {
					if (k.startsWith('$')) throw new Error('MongoDB operators are strictly prohibited in queries.')
				}

				if (keys.length === 1) {
					const op = keys[0]
					const value = fVal[op]
					if (op === 'equal') {
						out[fKey] = value
						continue
					}
					if (op === 'phrase') {
						out[fKey] = new RegExp(this.escapeRegExp(String(value)), 'i')
						continue
					}
					if (op === 'contains') {
						if (Array.isArray(value)) {
							out[fKey] = { $in: value }
						} else {
							out[fKey] = new RegExp(this.escapeRegExp(String(value)), 'i')
						}
						continue
					}
					if (op === 'range' && this.isRecord(value)) {
						const range: Record<string, unknown> = {}
						if (value.min !== undefined && value.min !== null) range.$gte = this.coerceRange(value.min)
						if (value.max !== undefined && value.max !== null) range.$lte = this.coerceRange(value.max)
						if (Object.keys(range).length > 0) out[fKey] = range
						continue
					}
				}

				// Unknown object shape: keep it as a plain equality value (backward compatible)
				out[fKey] = fVal
			} else if (typeof fVal === 'string' && fVal.includes('*')) {
				out[fKey] = new RegExp('^' + this.escapeRegExp(fVal).replace(/\\\*/g, '.*') + '$', 'i')
			} else if (Array.isArray(fVal)) {
				out[fKey] = { $in: fVal }
			} else {
				out[fKey] = fVal
			}
		}
		return out
	}

	// Dates arrive as ISO strings through the API; cast them so range filters compare correctly
	private coerceRange(value: unknown): unknown {
		if (typeof value === 'number') return value
		if (typeof value === 'string' && value.trim() !== '' && !/^-?\d+(\.\d+)?$/.test(value.trim()) && !Number.isNaN(Date.parse(value))) return new Date(value)
		return value
	}

	private isRecord(x: unknown): x is Record<string, unknown> {
		return typeof x === 'object' && x !== null && !Array.isArray(x)
	}

	private escapeRegExp(str: string): string {
		return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	}
}
