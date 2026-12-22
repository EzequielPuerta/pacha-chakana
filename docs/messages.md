# chakana: messages

<!-- Generated from the plugin's messages by `pnpm docs:messages`. Do not edit: change the messages, and run it again. A test fails while this file is out of date. -->

Everything chakana says to people, in es, en. There are 87 messages. Each key starts with the plugin's name, so it is clear where a text comes from.

## Change a text

Give the app's own words in `createPacha({ messages })`, by language and full key. It wins over what the plugin ships:

```ts
createPacha({
  plugins: [/* … */],
  messages: { en: { 'chakana.errors.invalidCredentials': 'My own text' } }
});
```

## Add a language

Give `messages` the language and whatever you have of the keys below. What you leave out is shown in the default language, and `pacha.missingMessages('pt')` lists what is left. See [internationalization](https://github.com/EzequielPuerta/pacha/blob/main/docs/i18n.md).

A message that takes values is a function: write yours with the same arguments, in the order they are listed.

## errors

| Key | es | en |
| --- | --- | --- |
| `chakana.errors.invalidCredentials` | `Credenciales inválidas` | `Invalid credentials` |
| `chakana.errors.emailRequired` | `Ingresá tu email` | `Enter your email` |
| `chakana.errors.notAuthenticated` | `No autenticado` | `Not authenticated` |
| `chakana.errors.superuserOnly` | `Solo los superusuarios pueden hacer esto` | `Only superusers can do this` |
| `chakana.errors.forbidden` | `No tenés permiso para hacer esto` | `You are not allowed to do this` |
| `chakana.errors.allFieldsRequired` | `Todos los campos son requeridos` | `All fields are required` |
| `chakana.errors.passwordsDontMatch` | `Las contraseñas no coinciden` | `Passwords do not match` |
| `chakana.errors.currentPasswordWrong` | `La contraseña actual es incorrecta` | `The current password is wrong` |
| `chakana.errors.userIdRequired` | `Falta el ID del usuario` | `User ID is required` |
| `chakana.errors.userNotFound` | `Usuario no encontrado` | `User not found` |
| `chakana.errors.emailInUse` | `El email ya está en uso` | `Email already in use` |
| `chakana.errors.accountInactive` | `La cuenta está inactiva` | `The account is inactive` |
| `chakana.errors.resetLinkInvalid` | `El enlace es inválido o expiró` | `The link is invalid or has expired` |
| `chakana.errors.useChangePasswordForSelf` | `Usá "Cambiar contraseña" para tu propia cuenta` | `Use "Change password" for your own account` |
| `chakana.errors.registrationClosed` | `El registro no está habilitado` | `Registration is closed` |
| `chakana.errors.roleNotFound` | `Rol no encontrado` | `Role not found` |
| `chakana.errors.roleInvalid` | `El rol necesita una clave (minúsculas, números, guiones) y un nombre` | `A role needs a key (lowercase letters, digits, dashes) and a name` |
| `chakana.errors.roleExists` | `Ya existe un rol con esa clave` | `A role with that key already exists` |
| `chakana.errors.roleBuiltIn` | `Este rol es interno y no se puede modificar` | `This role is internal and cannot be modified` |
| `chakana.errors.roleInUse` | `No se puede borrar: todavía hay personas con este rol` | `It cannot be deleted: people still have this role` |
| `chakana.errors.unknownPermission` | `Ese permiso no existe` | `That permission does not exist` |

## nav

| Key | es | en |
| --- | --- | --- |
| `chakana.nav.users` | `Usuarios` | `Users` |
| `chakana.nav.roles` | `Roles` | `Roles` |

## permissions

| Key | es | en |
| --- | --- | --- |
| `chakana.permissions.manageUsers` | `Gestionar usuarios` | `Manage users` |
| `chakana.permissions.manageRoles` | `Gestionar roles` | `Manage roles` |

## login

| Key | es | en |
| --- | --- | --- |
| `chakana.login.title` | `Iniciar sesión` | `Sign in` |
| `chakana.login.forgotTitle` | `Recuperar acceso` | `Recover access` |
| `chakana.login.forgotSent` | `Si el correo está registrado, te enviamos un enlace para restablecer la contraseña.` | `If the email is registered, we sent you a link to reset your password.` |
| `chakana.login.submit` | `Ingresar` | `Sign in` |
| `chakana.login.forgot` | `Olvidé mi contraseña` | `I forgot my password` |
| `chakana.login.sendLink` | `Enviar enlace` | `Send link` |
| `chakana.login.back` | `Volver al inicio de sesión` | `Back to sign in` |
| `chakana.login.placeholder` | `tu@email.com` | `you@email.com` |
| `chakana.login.createAccount` | `Crear una cuenta` | `Create an account` |
| `chakana.login.email` | `Email` | `Email` |
| `chakana.login.password` | `Contraseña` | `Password` |

## register

| Key | es | en |
| --- | --- | --- |
| `chakana.register.title` | `Crear una cuenta` | `Create an account` |
| `chakana.register.firstName` | `Nombre` | `First name` |
| `chakana.register.lastName` | `Apellido` | `Last name` |
| `chakana.register.submit` | `Crear cuenta` | `Create account` |
| `chakana.register.haveAccount` | `Ya tengo cuenta` | `I already have an account` |

## reset

| Key | es | en |
| --- | --- | --- |
| `chakana.reset.title` | `Restablecer contraseña` | `Reset password` |
| `chakana.reset.invalid` | `El enlace es inválido o expiró. Solicitá uno nuevo.` | `The link is invalid or has expired. Ask for a new one.` |
| `chakana.reset.backHome` | `Volver al inicio` | `Back to the start` |
| `chakana.reset.newPassword` | `Nueva contraseña` | `New password` |
| `chakana.reset.repeatPassword` | `Repetir nueva contraseña` | `Repeat new password` |
| `chakana.reset.save` | `Guardar contraseña` | `Save password` |

## users

| Key | es | en |
| --- | --- | --- |
| `chakana.users.labelOne` | `Usuario` | `User` |
| `chakana.users.labelMany` | `Usuarios` | `Users` |
| `chakana.users.changePassword` | `Cambiar contraseña` | `Change password` |
| `chakana.users.resetPassword` | `Restablecer contraseña` | `Reset password` |
| `chakana.users.deactivate` | `Desactivar` | `Deactivate` |

## roles

| Key | es | en |
| --- | --- | --- |
| `chakana.roles.labelOne` | `Rol` | `Role` |
| `chakana.roles.labelMany` | `Roles` | `Roles` |
| `chakana.roles.delete` | `Eliminar` | `Delete` |

## password

| Key | es | en |
| --- | --- | --- |
| `chakana.password.current` | `Contraseña actual` | `Current password` |
| `chakana.password.currentRequired` | `La contraseña actual es requerida` | `The current password is required` |
| `chakana.password.newRequired` | `La nueva contraseña es requerida` | `The new password is required` |
| `chakana.password.repeatRequired` | `Repetí la nueva contraseña` | `Repeat the new password` |
| `chakana.password.mismatch` | `Las contraseñas no coinciden` | `The passwords do not match` |
| `chakana.password.cancel` | `Cancelar` | `Cancel` |
| `chakana.password.save` | `Guardar` | `Save` |

## resetModal

| Key | es | en |
| --- | --- | --- |
| `chakana.resetModal.close` | `Cerrar` | `Close` |
| `chakana.resetModal.intro` | `Se enviará un enlace de restablecimiento de contraseña al correo de` | `A password reset link will be sent to the email of` |
| `chakana.resetModal.outro` | `El usuario podrá definir una nueva contraseña desde ese enlace.` | `The user will be able to choose a new password from that link.` |
| `chakana.resetModal.sent` | `` (email) => `Se envió un enlace de restablecimiento a ${email}.` `` | `` (email) => `A reset link was sent to ${email}.` `` |

## columns

| Key | es | en |
| --- | --- | --- |
| `chakana.columns.photo` | `Foto` | `Photo` |
| `chakana.columns.firstName` | `Nombre` | `First name` |
| `chakana.columns.lastName` | `Apellido` | `Last name` |
| `chakana.columns.firstNameExample` | `Juan` | `John` |
| `chakana.columns.lastNameExample` | `Pérez` | `Smith` |
| `chakana.columns.email` | `E-Mail` | `Email` |
| `chakana.columns.password` | `Contraseña` | `Password` |
| `chakana.columns.active` | `Activo` | `Active` |
| `chakana.columns.superuser` | `Superusuario` | `Superuser` |
| `chakana.columns.roles` | `Roles` | `Roles` |
| `chakana.columns.created` | `Creado` | `Created` |
| `chakana.columns.updated` | `Actualizado` | `Updated` |
| `chakana.columns.yes` | `Sí` | `Yes` |
| `chakana.columns.no` | `No` | `No` |
| `chakana.columns.roleKey` | `Clave` | `Key` |
| `chakana.columns.roleName` | `Nombre` | `Name` |
| `chakana.columns.permissions` | `Permisos` | `Permissions` |
| `chakana.columns.allPermissions` | `Todos` | `All` |
| `chakana.columns.origin` | `Origen` | `Origin` |
| `chakana.columns.builtIn` | `Interno` | `Built-in` |
| `chakana.columns.custom` | `Personalizado` | `Custom` |
