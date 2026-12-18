import { invoke } from '@tauri-apps/api/core'
import { isTauri } from './desktop'
import { loadLocalDocuments, saveLocalDocuments } from './storage'
import type { EditableBackup, LibraryFolder, LibraryState, SummaryDocument } from '../types'

export type LibraryOperation =
  | { type: 'createFolder' | 'renameFolder'; id: string; name: string }
  | { type: 'deleteFolder'; id: string }
  | { type: 'move'; ids: string[]; folderId: string | null }
  | { type: 'trash'; ids: string[] }
  | { type: 'restore'; ids: string[] }

const foldersKey = 'resumoselect.folders'
export function searchKey(value: string) { return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR') }

export async function loadLibrary(): Promise<LibraryState> {
  if (isTauri()) return invoke('load_library')
  let folders: LibraryFolder[] = []
  try { folders = JSON.parse(localStorage.getItem(foldersKey) ?? '[]') } catch { /* Old browser preview has no folders. */ }
  return { documents: loadLocalDocuments(), folders, unreadableIds: [] }
}

export async function changeLibrary(state: LibraryState, operation: LibraryOperation): Promise<LibraryState> {
  if (isTauri()) return invoke('change_library', { operation })
  let { folders, documents } = state
  const now = new Date().toISOString()
  if ('name' in operation && (!operation.name.trim() || operation.name.trim().length > 80)) throw Error('Use um nome de pasta entre 1 e 80 caracteres.')
  if (operation.type === 'createFolder') folders = [...folders, { id: operation.id, name: operation.name.trim() }]
  if (operation.type === 'renameFolder') folders = folders.map((folder) => folder.id === operation.id ? { ...folder, name: operation.name.trim() } : folder)
  if (operation.type === 'deleteFolder') {
    folders = folders.filter((folder) => folder.id !== operation.id)
    documents = documents.map((document) => document.folderId === operation.id ? { ...document, folderId: null, updatedAt: now } : document)
  }
  if (operation.type === 'restore') throw Error('A lixeira persistente exige o aplicativo para Windows.')
  if (operation.type === 'move' || operation.type === 'trash') {
    if (operation.ids.some((id) => !documents.some((document) => document.id === id))) throw Error('A seleção mudou. Selecione os documentos novamente.')
    if (operation.type === 'trash') throw Error('A lixeira persistente está disponível no aplicativo para Windows.')
    documents = documents.map((document) => operation.ids.includes(document.id) ? { ...document, folderId: operation.folderId, updatedAt: now } : document)
  }
  const previous = localStorage.getItem(foldersKey)
  localStorage.setItem(foldersKey, JSON.stringify(folders))
  if (!saveLocalDocuments(documents)) {
    if (previous === null) localStorage.removeItem(foldersKey); else localStorage.setItem(foldersKey, previous)
    throw Error('Não foi possível salvar a biblioteca. Libere espaço e tente novamente.')
  }
  return { ...state, folders, documents }
}

export async function readBackup(): Promise<EditableBackup | null> {
  if (!isTauri()) throw Error('A restauração de biblioteca exige o aplicativo Windows. Use Abrir para importar um resumo portátil.')
  return invoke('read_backup')
}
export async function restoreBackup(backup: EditableBackup, mode: 'keep' | 'replace' | 'copy'): Promise<LibraryState> {
  return invoke('restore_backup', { backup, mode })
}

export function describeBackupConflicts(current: SummaryDocument[], backup: EditableBackup) {
  const ids = new Set(current.map((document) => document.id))
  return backup.documents.filter((document) => ids.has(document.id))
}

export async function addImportedDocument(state: LibraryState, document: SummaryDocument, folder?: LibraryFolder): Promise<LibraryState> {
  if (isTauri()) return invoke('add_imported_document', { document, folder: folder ?? null })
  const folders = folder && !state.folders.some((item) => item.id === folder.id) ? [...state.folders, folder] : state.folders
  const documents = [{ ...document, folderId: folder?.id ?? null }, ...state.documents]
  const previous = localStorage.getItem(foldersKey)
  localStorage.setItem(foldersKey, JSON.stringify(folders))
  if (!saveLocalDocuments(documents)) {
    if (previous === null) localStorage.removeItem(foldersKey); else localStorage.setItem(foldersKey, previous)
    throw Error('Não foi possível salvar o documento importado.')
  }
  return { ...state, folders, documents }
}
