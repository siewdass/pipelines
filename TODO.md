# Estado del Proyecto: Pipelines

Esta lista de tareas (TODO) ayuda a visualizar qué componentes están terminados, cuáles están pendientes y qué integraciones faltan entre la API (NestJS), la App (React/Vite) y el Runtime.

> Orden de arreglo recomendado: Fase 0 (seguridad) → Fase 1 (flujos rotos) → Fase 2 (funcionalidad faltante) → Fase 3 (limpieza) → Fase 4 (DevOps).

---

## 🔒 Fase 0: Seguridad crítica (arreglar antes de exponer la API)

Causa común: el token de proyecto es público por diseño (el loader lo incrusta en el HTML) y varias rutas de administración solo piden ese token.

- [x] **Contraseñas de usuarios de proyecto en texto plano**: se guardan y comparan sin hash (`api/src/authentication/authentication.service.ts:12`, `authentication.controller.ts:40`). Usar bcrypt con hook en `UserSchema`.
- [x] **`/user/*` (usuarios, roles, permisos) sin autenticación real**: `UserAuthGuard` siempre devuelve `true` y ningún handler comprueba rol admin (`api/src/user/user.controller.ts:11`, `api/src/authorization/user.guard.ts:14`). Requiere guard real de cuenta o de rol admin.
- [x] **`/database/fetch` y `/database/tables` leen cualquier colección con solo el token de proyecto**, incluidos `users`, `roles` y `permissions` (`api/src/database/database.controller.ts:6`). Requiere `AccountAuthGuard`.
- [x] **`/assemble/*` sin guards**: cualquiera con el ID del proyecto (va dentro del token público) puede reescribir el código con IA y recompilarlo (`api/src/assemble/assemble.controller.ts:4`). Requiere `AccountAuthGuard` y comprobar propiedad del proyecto.
- [x] **Token de proyecto y de cuenta firmados con el mismo secreto** (`ACCOUNT_JWT_SECRET`): un token de proyecto pasa `AccountAuthGuard` (`api/src/authorization/account.guard.ts:21`, `api/src/project/project.guard.ts:25`). Usar secretos distintos y distinguir el tipo de token.
- [x] **Tokens aceptados sin verificar firma**: si `jwt.verify` falla caen a `jwt.decode` (`api/src/serve/serve.guard.ts:35`, `api/src/realtime/realtime.gateway.ts:59`). Eliminar el fallback.
- [x] **"Allowed Origins" nunca se aplica**: el guard solo registra un warning y permite el paso (`api/src/serve/serve.guard.ts:43`). Bloquear cuando el origen no esté registrado.
- [x] **Secretos con valor por defecto, CORS `*`, sin rate limiting**: sin `.env` arranca con `dev-account-secret`; `origin: '*'` en `api/src/main.ts:14`. Fallar al arrancar si faltan secretos, limitar orígenes y añadir rate limiting.
- [x] **`schemas` no está en las colecciones protegidas**: se puede leer y alterar el metadato de tablas por HTTP y por socket (`api/src/authorization/source.guard.ts:6`, `api/src/realtime/realtime.gateway.ts:36`).
- [x] **Proyectos nuevos totalmente públicos**: una colección solo se protege cuando un permiso la nombra (`api/src/authorization/source.guard.ts:67`). Revisar el diseño "público por defecto".

---

## 🐞 Fase 1: Construido pero no funciona

### API (NestJS)
- [x] **Upsert por campo único**: se validan los únicos antes de resolver el ID, así que actualizar sin cambiar ese campo siempre falla (`api/src/mutation/mutation.controller.ts:62`, `mutation.service.ts:8`).
- [x] **Filtros `equal`, `phrase`, `range`, `contains`**: aparecen en la documentación y en el prompt de Gemini, pero no están implementados; la IA genera filtros que nunca coinciden (`api/src/inquiry/inquiry.service.ts:118`, `inquiry.doc.ts:21`).
- [x] **Dos formatos de token de proyecto**: `create` firma `projectId` y "Regenerate" firma `id`; `ServeGuard` y el gateway solo leen `id` (`api/src/project/project.controller.ts:39` y `:140`, `serve.guard.ts:33`, `realtime.gateway.ts:60`). Unificar la carga del token.
- [x] **Asignar roles desde el panel**: se envía `roles`, pero `UpdateUserDto` no lo declara y `whitelist: true` lo elimina; devuelve éxito sin cambiar nada (`api/src/user/user.dto.ts:12`).
- [x] **Desplegar fuera de localhost**: la API busca el runtime con ruta relativa al directorio de ejecución (`api/src/serve/serve.controller.ts:114`). Pasar a variable de entorno.
- [x] **Errores HTTP inconsistentes**: las mutaciones devuelven 200 con `success: false` y `inquiry/index` devuelve 500 cuando no hay documento (`api/src/mutation/mutation.controller.ts:123`, `api/src/inquiry/inquiry.controller.ts:39`).
- [x] **Mutaciones anidadas sin transacciones en MongoDB standalone**: un fallo a medias deja datos inconsistentes (`api/src/mutation/mutation.controller.ts:42`). Documentar el requisito de réplica set o compensar.
- [x] **Sockets solo por `polling`**, sin WebSocket ni validación de mensajes (`api/src/realtime/realtime.gateway.ts:22`).

### Runtime
- [x] **Login en apps generadas**: el runtime solo envía `x-project-id` y el controlador de autenticación lee `project-id` (`runtime/src/network/index.tsx:25`, `api/src/authentication/authentication.controller.ts:35`).
- [x] **El JWT del usuario nunca viaja por HTTP**: el interceptor siempre prefiere el token de proyecto sobre el de usuario (`runtime/src/network/index.tsx:21`).
- [x] **Recarga en tiempo real tras una mutación**: se emite `refresh:<fuente>` y el servidor escucha `refresh`; además el socket solo conecta si hay una suscripción (`runtime/src/network/mutation.ts:51`, `api/src/realtime/realtime.gateway.ts:195`).
- [x] **`<Can>` tras recargar la página**: el usuario vive solo en memoria y no hay endpoint "me" (`runtime/src/network/authentication.ts:17`, `can.tsx:24`).
- [x] **`BASE_URL` fija en `http://localhost:8000`**: el bundle servido desde otro dominio no funciona (`runtime/src/network/index.tsx:8`).
- [x] **`useInquiry` devuelve `refetch` como tercer valor**, pero la documentación anuncia `pagination` (`runtime/src/network/inquiry.ts:65`).
- [x] **Mutaciones fallidas son silenciosas**: solo se registran en consola, no se notifica al usuario (`runtime/src/network/mutation.ts:55`).

### App (React + Vite)
- [x] **Contexto de proyecto global en el panel**: sale de un único `localStorage` y las rutas ignoran el `:id` de la URL (`management/src/pages/Projects/ProjectList.tsx:96`, `services/api.ts:22`).
- [x] **Claves de React Query sin proyecto**: `project-users`, `project-roles`, `project-permissions` y `docs-<tabla>` muestran datos del proyecto anterior durante un minuto (`management/src/pages/Projects/ProjectUsers.tsx:25`, `:33`, `:41`, `ProjectData.tsx:19`).

---

## 🧩 Fase 2: Funcionalidades faltantes o stubs

- [ ] **Recuperación y restablecimiento de contraseña**: los tres endpoints devuelven éxito sin hacer nada (`api/src/authentication/authentication.controller.ts:92`). Requiere generar token, enviar correo y guardar la nueva contraseña.
- [x] **Usuarios creados desde el panel no pueden entrar**: nacen sin contraseña y no hay flujo de invitación (`api/src/user/user.controller.ts:113`).
- [ ] **Ajustes de correo sin uso**: se guardan pero nada envía emails (`api/src/project/project.controller.ts:196`).
- [x] **Métricas**: la página muestra números fijos; no hay telemetría (`management/src/pages/Projects/ProjectMetrics.tsx:29`).
- [x] **Gestión de proyectos incompleta**: no se puede borrar un proyecto (ni su base de datos) ni editar nombre o descripción (`api/src/project/project.controller.ts`).
- [x] **Cuentas**: no pueden cambiar contraseña ni perfil; el DTO existe y el endpoint no (`api/src/account/account.dto.ts:16`).
- [x] **Interfaz extendida para mutaciones manuales** (`/mutation/upsert`, purge masivo).
- [x] **Importar/exportar esquemas y datos** desde el frontend al backend dinámico.
- [x] **Catálogos jerárquicos dependientes pre-cargados** (País → Estado → Ciudad) en los formularios de los proyectos.

---

## 🧹 Fase 3: Limpieza, documentación y calidad

- [x] **Eliminar la plantilla TailAdmin del panel**: Dashboard de e-commerce, menú con Charts, UI Elements, Basic Tables y páginas de demostración (`management/src/pages/Dashboard/Home.tsx`, `layout/AppSidebar.tsx`, `App.tsx`, y archivos huérfanos en `pages/UiElements`, `pages/Charts`, `pages/Tables`, `Blank.tsx`).
- [x] **Actualizar README**: describe rutas que no existen (`/client/*`, `/management/*`, `/database/create`) y variables de entorno incorrectas (`JWT_SECRET`, `BCRYPT_ROUNDS`); las reales son `MONGO_URI`, `PORT`, `USER_JWT_SECRET`, `ACCOUNT_JWT_SECRET`, `GEMINI_API_KEY`.
- [x] **Actualizar `runtime/DOCS.md`**: `window.PIPELINES` es un string (no `{ TOKEN }`), `Interface.Notification` es `useToast` y los iconos están en `window.Assets.Icons`.
- [x] **Actualizar el demo `runtime/index.jsx`**: usa `window.Interface.Notification` y `window.Interface.Icons`, que ya no existen (`runtime/src/index.ts:55`).
- [x] **Tokens reales commiteados**: en `runtime/index.html:9` y `api/scripts/pipeline.js:6`. Eliminarlos y regenerarlos.
- [x] **Dependencias fuera de lugar en la API**: `@tailwindcss/oxide`, `@types/react`, `ts-loader`, `ts-node` en `api/package.json`.
- [x] **Tipado estricto**: `noImplicitAny: false` en `api/tsconfig.json:21` y unas 190 apariciones de `any` en los tres paquetes, frente al "any prohibido" de `.cursorrules`.
- [x] **Configuración del editor contradictoria**: `.vscode/settings.json` pide espacios y `.cursorrules` pide tabs.
- [x] **Código sin uso**: `UserService` y `AuthorizationController` vacíos, `recover` y `save` con DTO equivocado, comentario sin terminar en `runtime/src/index.ts:91`.
- [x] **Scripts de depuración en `api/scripts`**: con IDs de proyecto fijos; moverlos o eliminarlos.
- [x] **Logs excesivos por petición** en controladores y guards; sustituir por un logger estructurado.

---

## 🛠 Fase 4: DevOps, CI/CD y Despliegue

### ✅ Completado
- [x] Configuración inicial de NestJS y conexión a MongoDB (Mongoose).
- [x] Configuración inicial del panel (Vite, React, Tailwind CSS) y del runtime (esbuild).
- [x] Documentación de API (Swagger/OpenAPI) en la ruta `/docs`.
- [x] ESLint configurado en la API y en el panel.

### ❌ Pendiente
- [x] Configurar un archivo `.env.example` en los tres paquetes.
- [ ] Variables de entorno robustas para Desarrollo, Staging y Producción.
- [x] Crear Dockerfiles para la API, la App y el runtime (opcional, recomendado).
- [x] Configurar `docker-compose.yml` para MongoDB y servicios locales.
- [x] **Errores `TS2686` en `runtime/src/components/form/`**: corregidos los imports de `React` para que `pnpm --dir runtime run type-check` pase con 0 errores.
- [x] **Migrar a Biome** (`biome.json` en la raíz, reemplazando ESLint/Prettier/Husky).
- [x] CI/CD: GitHub Actions (o GitLab CI) para pruebas en cada PR.
- [ ] Añadir pruebas unitarias (Jest) para controladores y servicios.
- [ ] Añadir pruebas E2E para flujos críticos (Login → Mutación → Consulta).
- [x] Configurar rate limiting para endpoints públicos (Login/Registro).
- [x] Logs estructurados (Winston o Pico) en lugar de `ConsoleLogger`.
- [ ] Scripts para popular o limpiar la base de datos localmente (Seeding).
- [ ] Preparar el despliegue a producción (Vercel/Netlify para la App, Render/Railway/AWS para la API).
