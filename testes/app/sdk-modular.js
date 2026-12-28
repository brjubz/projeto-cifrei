// Imitação do SDK "modular" (o que o painel do admin importa do gstatic), por cima de sdk-falso.js.
// Este trecho é juntado depois do sdk-falso e exporta as funções usadas pelo painel.
const banco = () => window.firebase.firestore();
const foto = s => ({ id: s.id, ref: s.ref, exists: () => s.exists, data: () => s.data(), metadata: s.metadata });
const resultado = r => (r.tipo === 'doc' ? r.get().then(foto) : r.get());

export const initializeApp = (config, name) => { window.firebase.initializeApp(config); return { name: name || '[DEFAULT]' }; };
export const getApps = () => [];
export const getApp = name => ({ name });
export const getAuth = () => window.firebase.auth();
export const signInAnonymously = auth => auth.signInAnonymously();
export const getFirestore = () => banco();
export const collection = (db, ...seg) => banco().collection(seg.join('/'));
export const doc = (base, ...seg) => (base && base.tipo === 'col' ? base.doc(seg[0]) : banco().doc(seg.join('/')));
export const where = (campo, op, valor) => ({ where: [campo, op, valor] });
export const orderBy = () => ({});
export const limit = () => ({});
export const query = (ref, ...partes) => partes.reduce((q, p) => (p.where ? q.where(...p.where) : q), ref);
export const getDoc = resultado;
export const getDocs = resultado;
export const setDoc = (ref, dados, opcoes) => ref.set(dados, opcoes);
export const deleteDoc = ref => ref.delete();
export const onSnapshot = (ref, ok, erro) => ref.onSnapshot(s => ok(ref.tipo === 'doc' ? foto(s) : s), erro);
export const runTransaction = (db, fn) => banco().runTransaction(tx => fn({
  get: ref => tx.get(ref).then(foto), set: tx.set, update: tx.update, delete: tx.delete,
}));
