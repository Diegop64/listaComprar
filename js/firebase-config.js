// Configuración de la app web de Firebase (proyecto listacompra-6e108).
//
// Estos valores NO son secretos: van en cualquier web que use Firebase. La seguridad la dan el
// inicio de sesión y las reglas de Firestore (ver README), así que este archivo puede ir en el repo.
//
// Cópialos de: Firebase Console → ⚙ Configuración del proyecto → General → Tus apps → app web → Config.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDzFFLIhp3rI2EP37zHkDiDX1i4c9LzmkM",
  authDomain: "listacompra-6e108.firebaseapp.com",
  projectId: "listacompra-6e108",
  storageBucket: "listacompra-6e108.firebasestorage.app",
  messagingSenderId: "450642184477",
  appId: "1:450642184477:web:58d499eb78bc4657ec39f4"
};

// Base de datos de Firestore. "(default)" es la normal; si al crearla le pusiste otro
// identificador (por ejemplo "listacompra"), escríbelo aquí.
export const FIRESTORE_DB = "(default)";

// Colecciones donde se guarda todo.
export const COLECCIONES = {
  articulos: "listaCompra",       // lo que hay que comprar
  historial: "historialCompra",   // registro de añadidos, comprados, eliminados... (solo se añade)
};

// Quién puede entrar. La pantalla de inicio muestra estos nombres; cada uno es un usuario de
// Firebase Authentication con este correo (el correo no tiene que existir de verdad: solo
// sirve de "nombre de usuario"; Firebase no envía nada).
export const USUARIOS = [
  { id: "diego",    nombre: "Diego",    email: "diego@listacompra-6e108.firebaseapp.com",    color: "#4f8cff" },
  { id: "marina",   nombre: "Marina",   email: "marina@listacompra-6e108.firebaseapp.com",   color: "#e0679b" },
  { id: "servidor", nombre: "Servidor", email: "servidor@listacompra-6e108.firebaseapp.com", color: "#8a8f98", oculto: true },
];
