<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useDisplay } from 'vuetify';
import MarkdownIt from 'markdown-it';

defineProps({ mode: { type: String, required: true } });
defineEmits(['toggle-mode']);

const tableDefinitions = {
  users: {
    label: 'Users',
    fields: [
      { name: 'name', label: 'Name' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'username', label: 'Username' },
      { name: 'password', label: 'Password', type: 'password' }
    ]
  },
  applicationsettings: {
    label: 'Application settings',
    fields: [
      { name: 'settingName', label: 'Setting name', required: true },
      { name: 'settingValue', label: 'Setting value' }
    ]
  },
  locations: {
    label: 'Locations',
    fields: [
      { name: 'name', label: 'Name' },
      { name: 'description', label: 'Description', multiline: true },
      { name: 'parentLocation', label: 'Parent location', type: 'number', optionsSource: 'locations' }
    ]
  },
  characters: {
    label: 'Characters',
    fields: [
      { name: 'name', label: 'Name' },
      { name: 'type', label: 'Type', options: ['Player Character', 'DM Character', 'NPC', 'Guild', 'Military', 'Business', 'Church/Religion', 'Deity', 'Demon', 'Sponsor', 'Misc'] },
      { name: 'role', label: 'Role' },
      { name: 'location', label: 'Location', type: 'number', optionsSource: 'locations' },
      { name: 'affiliation', label: 'Affiliation', type: 'number', optionsSource: 'characters' }
    ]
  },
  characterdetails: {
    label: 'Character details',
    fields: [
      { name: 'characterId', label: 'Character ID', type: 'number' },
      { name: 'strength', label: 'Strength', type: 'number' },
      { name: 'dexterity', label: 'Dexterity', type: 'number' },
      { name: 'constitution', label: 'Constitution', type: 'number' },
      { name: 'intelligence', label: 'Intelligence', type: 'number' },
      { name: 'wisdom', label: 'Wisdom', type: 'number' },
      { name: 'charisma', label: 'Charisma', type: 'number' },
      { name: 'race', label: 'Race' },
      { name: 'characterClass', label: 'Class' },
      { name: 'level', label: 'Level', type: 'number' },
      { name: 'alignment', label: 'Alignment' },
      { name: 'sponsor', label: 'Sponsor', type: 'number', optionsSource: 'characters' }
    ]
  },
  reputation: {
    label: 'Reputation',
    fields: [
      { name: 'characterId', label: 'Character ID', type: 'number' },
      { name: 'targetId', label: 'Target ID', type: 'number' },
      { name: 'adjustment', label: 'Adjustment', type: 'number' },
      { name: 'note', label: 'Note', multiline: true }
    ]
  },
  sessionnotes: {
    label: 'Session notes',
    fields: [
      { name: 'createdAt', label: 'Created at', readonly: true },
      { name: 'notes', label: 'Notes', multiline: true }
    ]
  }
};

const defaultDatabaseTableName = 'locations';
const tableName = ref(defaultDatabaseTableName);
const records = ref([]);
const form = ref(emptyForm(tableDefinitions[defaultDatabaseTableName]));
const editingId = ref(null);
const showEditorForm = ref(false);
const sessionLocationIds = ref([]);
const sessionCharacterIds = ref([]);
const characterFilter = ref('');
const characterDetailsForm = ref(emptyCharacterDetailsForm());
const characterDetailsRecordId = ref(null);
const loading = ref(false);
const message = ref(null);
const authLoading = ref(true);
const authenticated = ref(false);
const authUser = ref(null);
const loginForm = ref({ identifier: '', password: '' });
const loginError = ref(null);
const resetForm = ref({ currentPassword: '', password: '', confirmation: '' });
const resetError = ref(null);
const resetLoading = ref(false);
const appName = ref('WorldBuilder');
const basePath = ref('');
const page = ref(getPageForPath(window.location.pathname));
const menuOpen = ref(false);
const { mobile } = useDisplay();
const userMenuOpen = ref(false);
const returnPath = ref('/');
const adminUsers = ref([]);
const selectedAdminUserId = ref(null);
const selectedAdminUserForm = ref({ name: '', email: '', username: '', password: '', canWrite: false, isAdministrator: false, mustResetPassword: false });
const appNameForm = ref('');
const baseUrlForm = ref('/');
const baseUrlLocked = ref(false);
const baseUrlSource = ref('database');
const trustedProxiesForm = ref('');
const trustedProxiesLocked = ref(false);
const trustedProxiesSource = ref('database');
const versions = ref({ appVersion: '', dbVersion: '' });
const newUser = ref({ name: '', email: '', username: '', password: '', canWrite: false, isAdministrator: false, mustResetPassword: true });
const relatedCharacters = ref([]);
const relatedLocations = ref([]);
const relatedReputation = ref([]);
const relatedCharacterDetails = ref([]);
const relatedCharacterNotes = ref([]);
const relatedLocationNotes = ref([]);
const optionCharacters = ref([]);
const optionLocations = ref([]);
const selectedCharacterId = ref(null);
const selectedLocationId = ref(null);
const characterNoteForm = ref({ note: '' });
const locationNoteForm = ref({ note: '' });
const reputationForm = ref({ targetId: '', adjustment: '', note: '' });
const showCharacterNoteDialog = ref(false);
const showLocationNoteDialog = ref(false);
const showReputationDialog = ref(false);
const imageFileInput = ref(null);
const imageExists = ref(false);
const imageRevision = ref(0);
let imageRequestId = 0;
const definition = computed(() => tableDefinitions[tableName.value]);
const databaseTables = computed(() => Object.entries(tableDefinitions).filter(([name]) => !['users', 'applicationsettings'].includes(name)));
const databaseTableNames = computed(() => databaseTables.value.map(([name]) => name));
const viewNavigationTableNames = ['characters', 'locations', 'sessionnotes'];
const editableTableNames = ['characters', 'locations', 'sessionnotes'];
const editTables = computed(() => databaseTables.value.filter(([name]) => editableTableNames.includes(name)));
const viewTables = computed(() => databaseTables.value.filter(([name]) => viewNavigationTableNames.includes(name)));
const canWrite = computed(() => Boolean(authUser.value?.canWrite));
const isAdminPage = computed(() => page.value === 'admin');
const isEditPage = computed(() => page.value === 'edit');
const canEditCurrentTable = computed(() => editableTableNames.includes(tableName.value));
const characterDetailFields = computed(() => tableDefinitions.characterdetails.fields.filter((field) => !['id', 'characterId'].includes(field.name)));
const characterStatNames = new Set(['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']);
const characterStatFields = computed(() => characterDetailFields.value.filter((field) => characterStatNames.has(field.name)));
const otherCharacterDetailFields = computed(() => characterDetailFields.value.filter((field) => !characterStatNames.has(field.name)));
const showCharacterDetailsFields = computed(() => (
  page.value === 'edit'
  && tableName.value === 'characters'
  && supportsCharacterDetailsType(form.value.type)
));
const characterSelectItems = computed(() => records.value.map((character) => ({
  title: `${character.id}: ${formatValue(character.name) || '(unnamed)'}`,
  value: character.id
})));
const locationSelectItems = computed(() => records.value.map((location) => ({
  title: `${location.id}: ${formatValue(location.name) || '(unnamed)'}`,
  value: location.id
})));
const filteredRecords = computed(() => {
  if (!(isEditPage.value && tableName.value === 'characters')) {
    return records.value;
  }

  const query = characterFilter.value.trim().toLowerCase();
  if (!query) {
    return records.value;
  }

  return records.value.filter((record) => {
    const searchText = [
      record.id,
      record.name,
      record.type,
      record.role,
      record.location,
      record.affiliation
    ].map((value) => formatValue(value).toLowerCase()).join(' ');
    return searchText.includes(query);
  });
});
const selectedCharacter = computed(() => records.value.find((character) => Number(character.id) === Number(selectedCharacterId.value)) || null);
const selectedLocation = computed(() => records.value.find((location) => Number(location.id) === Number(selectedLocationId.value)) || null);
const imageEntity = computed(() => {
  if (page.value === 'edit' && showEditorForm.value && editingId.value !== null && ['characters', 'locations'].includes(tableName.value)) {
    return { resource: tableName.value, id: editingId.value };
  }
  if (page.value !== 'view') return null;
  if (tableName.value === 'characters' && selectedCharacter.value) {
    return { resource: 'characters', id: selectedCharacter.value.id };
  }
  if (tableName.value === 'locations' && selectedLocation.value) {
    return { resource: 'locations', id: selectedLocation.value.id };
  }
  return null;
});
const imageEntityKey = computed(() => imageEntity.value ? `${imageEntity.value.resource}:${imageEntity.value.id}` : '');
const imageUrl = computed(() => imageEntity.value
  ? `${apiUrl(`${imageEntity.value.resource}/${imageEntity.value.id}/image`)}?v=${imageRevision.value}`
  : '');
const selectedCharacterDetails = computed(() => {
  if (!selectedCharacter.value) return null;
  return relatedCharacterDetails.value.find((details) => Number(details.characterId) === Number(selectedCharacter.value.id)) || null;
});
const selectedCharacterReputation = computed(() => {
  if (!selectedCharacter.value) return [];
  const selectedId = Number(selectedCharacter.value.id);
  return relatedReputation.value.filter((entry) => Number(entry.characterId) === selectedId);
});
const selectedCharacterReputationSummary = computed(() => {
  if (!selectedCharacter.value) return [];

  const selectedId = Number(selectedCharacter.value.id);
  const entries = selectedCharacterReputation.value;
  const sumsByTarget = new Map();

  entries.forEach((entry) => {
    const targetId = Number(entry.targetId);
    if (!Number.isInteger(targetId)) return;
    const current = sumsByTarget.get(targetId) || 0;
    sumsByTarget.set(targetId, current + Number(entry.adjustment || 0));
  });

  return Array.from(sumsByTarget.entries()).map(([targetId, adjustmentSum]) => {
    const target = relatedCharacters.value.find((character) => Number(character.id) === targetId);
    const score = 50 + adjustmentSum;
    return {
      targetId,
      targetName: target ? formatValue(target.name) || `(Character #${targetId})` : `(Character #${targetId})`,
      score,
      descriptor: getReputationDescriptor(score)
    };
  });
});
const selectedReputationTargetId = ref(null);
const selectedReputationEntries = computed(() => {
  if (!selectedCharacter.value || !Number.isInteger(Number(selectedReputationTargetId.value))) return [];

  const selectedId = Number(selectedCharacter.value.id);
  const targetId = Number(selectedReputationTargetId.value);
  return relatedReputation.value.filter((entry) => Number(entry.characterId) === selectedId && Number(entry.targetId) === targetId);
});
const selectedCharacterNotes = computed(() => {
  if (!selectedCharacter.value) return [];
  const selectedId = Number(selectedCharacter.value.id);
  return relatedCharacterNotes.value.filter((entry) => Number(entry.characterId) === selectedId);
});
const selectedLocationNotes = computed(() => {
  if (!selectedLocation.value) return [];
  const selectedId = Number(selectedLocation.value.id);
  return relatedLocationNotes.value.filter((entry) => Number(entry.locationId) === selectedId);
});
const selectedLocationResidents = computed(() => {
  if (!selectedLocation.value) return [];
  const selectedId = Number(selectedLocation.value.id);
  return relatedCharacters.value.filter((character) => Number(character.location) === selectedId);
});
const selectedLocationParent = computed(() => {
  if (!selectedLocation.value?.parentLocation) return null;
  return relatedLocations.value.find((location) => Number(location.id) === Number(selectedLocation.value.parentLocation)) || null;
});

function allowedTableNamesForPage(pageName) {
  if (pageName === 'edit') return editTables.value.map(([name]) => name);
  if (pageName === 'view') return viewTables.value.map(([name]) => name);
  return databaseTableNames.value;
}

function supportsCharacterDetailsType(type) {
  return ['Player Character', 'DM Character', 'NPC'].includes(type);
}

function getReputationDescriptor(score) {
  if (score <= 10) return 'Hated';
  if (score <= 20) return 'Disliked';
  if (score <= 40) return 'Distrusted';
  if (score <= 59) return 'Neutral';
  if (score <= 79) return 'Trusted';
  if (score <= 90) return 'Liked';
  if (score <= 140) return 'Loved';
  return 'Worshipped';
}

function getPageForPath(path) {
  const relativePath = getRelativePath(path);
  if (relativePath === '/' || relativePath === '/character' || relativePath === '/location' || relativePath === '/sessions' || relativePath === '/view' || relativePath.startsWith('/view/')) return 'view';
  if (relativePath === '/login') return 'login';
  if (relativePath === '/reset-password') return 'reset-password';
  if (relativePath === '/admin') return 'admin';
  if (relativePath === '/settings') return 'settings';
  if (relativePath === '/edit/characters' || relativePath === '/edit/locations' || relativePath === '/edit/sessions') return 'edit';
  return 'view';
}

function getTableFromPath(path) {
  const relativePath = getRelativePath(path);
  if (relativePath === '/' || relativePath === '/character') return 'characters';
  if (relativePath === '/location') return 'locations';
  if (relativePath === '/sessions') return 'sessionnotes';
  if (relativePath === '/edit/characters') return 'characters';
  if (relativePath === '/edit/locations') return 'locations';
  if (relativePath === '/edit/sessions') return 'sessionnotes';
  const match = relativePath.match(/^\/view\/([^/]+)$/);
  if (!match) return null;
  const candidate = decodeURIComponent(match[1]);
  return databaseTableNames.value.includes(candidate) ? candidate : null;
}

function syncTableFromPath(path) {
  const currentPage = getPageForPath(path);
  const allowedTableNames = allowedTableNamesForPage(currentPage);
  const routeTable = getTableFromPath(path);
  if (routeTable && allowedTableNames.includes(routeTable)) {
    tableName.value = routeTable;
    return;
  }

  if (!allowedTableNames.includes(tableName.value)) {
    tableName.value = allowedTableNames[0] || defaultDatabaseTableName;
  }
}

function detectBasePathFromLocation() {
  const pathname = window.location.pathname.replace(/\/$/, '') || '/';
  const routeRoots = ['/login', '/reset-password', '/admin', '/settings', '/edit', '/view', '/character', '/location', '/sessions'];

  for (const routeRoot of routeRoots) {
    if (pathname === routeRoot || pathname.startsWith(`${routeRoot}/`)) return '';

    const index = pathname.lastIndexOf(routeRoot);
    if (index > 0) {
      const suffix = pathname.slice(index);
      if (suffix === routeRoot || suffix.startsWith(`${routeRoot}/`)) {
        const prefix = pathname.slice(0, index);
        return normalizeBasePath(prefix || '/');
      }
    }
  }

  if (pathname.endsWith('/')) {
    for (const routeRoot of routeRoots) {
      if (pathname === `${routeRoot}/`) return '';
      if (pathname.endsWith(`${routeRoot}/`)) {
        const prefix = pathname.slice(0, -(routeRoot.length + 1));
      return normalizeBasePath(prefix || '/');
      }
    }
  }

  return pathname === '/' ? '' : normalizeBasePath(pathname);
}

function getRelativePath(path) {
  if (basePath.value && path.startsWith(basePath.value)) {
    const relative = path.slice(basePath.value.length);
    return relative ? (relative.startsWith('/') ? relative : `/${relative}`) : '/';
  }

  return path || '/';
}

function normalizeBasePath(value) {
  const trimmed = String(value || '/').trim();
  if (!trimmed || trimmed === '/') return '';
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/$/, '');
}

function withBasePath(pathname) {
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${basePath.value}${path}`;
}

function routeHref(pathname) {
  return withBasePath(pathname);
}

function tablePagePath(name, targetPage = page.value) {
  if (targetPage === 'view') {
    if (name === 'characters') return '/character';
    if (name === 'locations') return '/location';
    if (name === 'sessionnotes') return '/sessions';
  }

  if (targetPage === 'edit') {
    if (name === 'characters') return '/edit/characters';
    if (name === 'locations') return '/edit/locations';
    if (name === 'sessionnotes') return '/edit/sessions';
    return '/edit/characters';
  }

  const base = targetPage === 'edit' ? '/edit' : '/view';
  return `${base}/${encodeURIComponent(name)}`;
}

function apiUrl(name) {
  return withBasePath(`/api/${name}`);
}

function entityPath(resource, id) {
  return `${resource === 'locations' ? '/location' : '/character'}?id=${encodeURIComponent(id)}`;
}

const sessionMarkdown = new MarkdownIt({ html: false, breaks: true });

function sessionEntityData(entry) {
  const named = new Map();
  for (const [resource, entities] of [['locations', optionLocations.value], ['characters', optionCharacters.value]]) {
    for (const entity of entities) {
      const name = String(entity.name || '').trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const matches = named.get(key) || [];
      matches.push({ ...entity, resource, name });
      named.set(key, matches);
    }
  }
  const candidates = [...named.values()].filter((matches) => matches.length === 1).map(([entity]) => entity)
    .sort((left, right) => right.name.length - left.name.length);
  const locations = new Map(optionLocations.value.filter((entity) => (entry.locationIds || []).includes(entity.id)).map((entity) => [entity.id, entity]));
  const characters = new Map(optionCharacters.value.filter((entity) => (entry.characterIds || []).includes(entity.id)).map((entity) => [entity.id, entity]));
  const tokens = sessionMarkdown.parse(entry.notes || '', {});

  for (const block of tokens) {
    if (block.type !== 'inline' || !block.children) continue;
    let linkDepth = 0;
    const children = [];
    for (const token of block.children) {
      if (token.type === 'link_open') linkDepth += 1;
      if (token.type === 'text' && linkDepth === 0) {
        let remaining = token.content;
        while (remaining) {
          let match = null;
          for (const entity of candidates) {
            const escaped = entity.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const expression = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, 'iu');
            const found = expression.exec(remaining);
            if (!found) continue;
            const start = found.index + found[1].length;
            if (!match || start < match.start || (start === match.start && found[2].length > match.text.length)) {
              match = { start, text: found[2], entity };
            }
          }
          if (!match) {
            const text = new token.constructor('text', '', 0);
            text.content = remaining;
            children.push(text);
            break;
          }
          if (match.start > 0) {
            const before = new token.constructor('text', '', 0);
            before.content = remaining.slice(0, match.start);
            children.push(before);
          }
          const open = new token.constructor('link_open', 'a', 1);
          open.attrSet('href', withBasePath(entityPath(match.entity.resource, match.entity.id)));
          const text = new token.constructor('text', '', 0);
          text.content = match.text;
          children.push(open, text, new token.constructor('link_close', 'a', -1));
          const target = match.entity.resource === 'locations' ? locations : characters;
          target.set(match.entity.id, match.entity);
          remaining = remaining.slice(match.start + match.text.length);
        }
      } else {
        children.push(token);
      }
      if (token.type === 'link_close') linkDepth -= 1;
    }
    block.children = children;
  }

  return {
    html: sessionMarkdown.renderer.render(tokens, sessionMarkdown.options, {}),
    locations: [...locations.values()],
    characters: [...characters.values()]
  };
}

const renderedSessions = computed(() => tableName.value === 'sessionnotes' && page.value === 'view'
  ? records.value.map((entry) => ({ ...entry, rendered: sessionEntityData(entry) }))
  : []);

function emptyForm(table) {
  return Object.fromEntries(table.fields.filter((field) => field.name !== 'id' && !field.readonly).map((field) => [field.name, '']));
}

function emptyCharacterDetailsForm() {
  return Object.fromEntries(
    tableDefinitions.characterdetails.fields
      .filter((field) => !['id', 'characterId'].includes(field.name))
      .map((field) => [field.name, ''])
  );
}

function formatValue(value) {
  return value === null || value === undefined ? '' : String(value);
}

function editableFields(table) {
  return table.fields.filter((field) => field.name !== 'id' && !field.readonly);
}

function usesSelectField(field) {
  return Boolean(field.options || field.optionsSource);
}

watch(imageEntityKey, async (entityKey) => {
  const requestId = ++imageRequestId;
  imageExists.value = false;
  if (!entityKey) return;

  try {
    const response = await fetch(imageUrl.value, { method: 'HEAD', credentials: 'same-origin' });
    if (response.status === 401) {
      authenticated.value = false;
      authUser.value = null;
      return;
    }
    if (!response.ok && response.status !== 404) throw new Error('Unable to check for an entity image.');
    if (requestId === imageRequestId) imageExists.value = response.ok;
  } catch (error) {
    if (requestId === imageRequestId) {
      message.value = { severity: 'error', text: error.message || 'Unable to check for an entity image.' };
    }
  }
});

function chooseEntityImage() {
  if (canWrite.value && imageEntity.value) imageFileInput.value?.click();
}

async function uploadEntityImage(event) {
  const file = event.target.files?.[0];
  const entity = imageEntity.value;
  if (!file || !entity || !canWrite.value) return;
  const entityKey = `${entity.resource}:${entity.id}`;
  const imageEndpoint = apiUrl(`${entity.resource}/${entity.id}/image`);

  try {
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      throw new Error('Choose a JPEG or PNG image.');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Image must be 25 MiB or smaller.');
    }

    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width > 8000 || height > 8000) {
      throw new Error('Image dimensions must not exceed 8000 by 8000 pixels.');
    }

    const response = await fetch(imageEndpoint, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': file.type },
      body: file
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Unable to upload image.');
    }

    imageRevision.value += 1;
    if (imageEntityKey.value === entityKey) {
      imageRequestId += 1;
      imageExists.value = true;
    }
    message.value = { severity: 'success', text: 'Image uploaded.' };
  } catch (error) {
    message.value = { severity: 'error', text: error.message || 'Unable to upload image.' };
  } finally {
    event.target.value = '';
  }
}

function resetCharacterDetailsState() {
  characterDetailsForm.value = emptyCharacterDetailsForm();
  characterDetailsRecordId.value = null;
}

async function loadCharacterDetailsForCharacter(characterId) {
  resetCharacterDetailsState();
  if (!Number.isInteger(characterId)) return;

  const response = await fetch(apiUrl('characterdetails'), { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Unable to load character details.');

  const details = await response.json();
  const match = details.find((entry) => Number(entry.characterId) === characterId);
  if (!match) return;

  characterDetailsRecordId.value = match.id;
  characterDetailsForm.value = Object.fromEntries(characterDetailFields.value.map((field) => [field.name, formatValue(match[field.name])]))
}

function hasCharacterDetailsValues() {
  return characterDetailFields.value.some((field) => formatValue(characterDetailsForm.value[field.name]).trim() !== '');
}

function getCharacterDetailsPayload(characterId) {
  const payload = { characterId };
  characterDetailFields.value.forEach((field) => {
    const value = characterDetailsForm.value[field.name];
    payload[field.name] = field.type === 'number' ? (value === '' ? null : Number(value)) : (value === '' ? null : value);
  });
  return payload;
}

async function saveCharacterDetailsForCharacter(characterId) {
  if (!supportsCharacterDetailsType(form.value.type)) return;
  if (!hasCharacterDetailsValues() && characterDetailsRecordId.value === null) return;

  const payload = getCharacterDetailsPayload(characterId);
  const endpoint = characterDetailsRecordId.value === null
    ? apiUrl('characterdetails')
    : `${apiUrl('characterdetails')}/${characterDetailsRecordId.value}`;
  const method = characterDetailsRecordId.value === null ? 'POST' : 'PUT';
  const response = await fetch(endpoint, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Unable to save character details.');
  }

  const saved = await response.json().catch(() => ({}));
  if (saved?.id) {
    characterDetailsRecordId.value = saved.id;
  }
}

async function addCharacterNote() {
  if (!canWrite.value || !selectedCharacter.value) return;
  const note = String(characterNoteForm.value.note || '').trim();
  if (!note) {
    message.value = { severity: 'error', text: 'Character note is required.' };
    return;
  }

  const response = await fetch(apiUrl('characternotes'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId: selectedCharacter.value.id, note })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to add character note.');
  characterNoteForm.value.note = '';
  showCharacterNoteDialog.value = false;
  await loadLinkedViewData();
}

async function addLocationNote() {
  if (!canWrite.value || !selectedLocation.value) return;
  const note = String(locationNoteForm.value.note || '').trim();
  if (!note) {
    message.value = { severity: 'error', text: 'Location note is required.' };
    return;
  }

  const response = await fetch(apiUrl('locationnotes'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locationId: selectedLocation.value.id, note })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to add location note.');
  locationNoteForm.value.note = '';
  showLocationNoteDialog.value = false;
  await loadLinkedViewData();
}

async function addCharacterReputation() {
  if (!canWrite.value || !selectedCharacter.value) return;

  const targetId = reputationForm.value.targetId === '' ? null : Number(reputationForm.value.targetId);
  const adjustment = reputationForm.value.adjustment === '' ? null : Number(reputationForm.value.adjustment);
  const note = reputationForm.value.note === '' ? null : reputationForm.value.note;

  if (!Number.isInteger(targetId)) {
    message.value = { severity: 'error', text: 'Target character is required.' };
    return;
  }

function openLocationNoteDialog() {
  if (!canWrite.value || !selectedLocation.value) return;
  locationNoteForm.value.note = '';
  showLocationNoteDialog.value = true;
}
  if (adjustment === null || Number.isNaN(adjustment)) {
    message.value = { severity: 'error', text: 'Adjustment is required.' };
    return;
  }

  const response = await fetch(apiUrl('reputation'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId: selectedCharacter.value.id, targetId, adjustment, note })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to add reputation entry.');

  reputationForm.value = { targetId: '', adjustment: '', note: '' };
  showReputationDialog.value = false;
  await loadLinkedViewData();
}

function openCharacterNoteDialog() {
  if (!canWrite.value || !selectedCharacter.value) return;
  characterNoteForm.value.note = '';
  showCharacterNoteDialog.value = true;
}

function openReputationDialog() {
  if (!canWrite.value || !selectedCharacter.value) return;
  reputationForm.value = { targetId: '', adjustment: '', note: '' };
  showReputationDialog.value = true;
}

function openReputationEntryDetails(targetId) {
  selectedReputationTargetId.value = targetId;
}

async function deleteReputationEntry(reputationId) {
  if (!canWrite.value || !Number.isInteger(Number(reputationId))) return;
  if (!window.confirm('Delete this reputation entry?')) return;

  const response = await fetch(`${apiUrl('reputation')}/${reputationId}`, { method: 'DELETE' });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Unable to delete reputation entry.');
  }

  await loadLinkedViewData();
}

async function updateReputationEntry(entry) {
  if (!canWrite.value || !entry?.id) return;

  const response = await fetch(`${apiUrl('reputation')}/${entry.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      characterId: entry.characterId,
      targetId: entry.targetId,
      adjustment: entry.adjustment === '' ? null : Number(entry.adjustment),
      note: entry.note === '' ? null : entry.note
    })
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Unable to update reputation entry.');
  await loadLinkedViewData();
}

async function goToEditCharacterFromView() {
  if (!selectedCharacter.value || !canWrite.value) return;
  await navigate('/edit/characters');
  editRecord(selectedCharacter.value);
}

async function goToEditLocationFromView() {
  if (!selectedLocation.value || !canWrite.value) return;
  await navigate('/edit/locations');
  editRecord(selectedLocation.value);
}

function getFieldOptions(field) {
  if (field.optionsSource === 'characters') {
    const source = tableName.value === 'characters' ? records.value : optionCharacters.value;
    return source.map((character) => ({
      title: `${character.id}: ${formatValue(character.name) || '(unnamed)'}`,
      value: character.id
    }));
  }

  if (field.optionsSource === 'locations') {
    const source = tableName.value === 'locations' ? records.value : optionLocations.value;
    return source
      .filter((location) => !(tableName.value === 'locations' && editingId.value !== null && Number(location.id) === Number(editingId.value)))
      .map((location) => ({
        title: `${location.id}: ${formatValue(location.name) || '(unnamed)'}`,
        value: location.id
      }));
  }

  return field.options || [];
}

async function loadOptionLookups() {
  const [charactersResponse, locationsResponse] = await Promise.all([
    fetch(apiUrl('characters'), { credentials: 'same-origin' }),
    fetch(apiUrl('locations'), { credentials: 'same-origin' })
  ]);

  if (!charactersResponse.ok || !locationsResponse.ok) {
    throw new Error('Unable to load linked option data.');
  }

  optionCharacters.value = await charactersResponse.json();
  optionLocations.value = await locationsResponse.json();
}

async function navigate(path, { replace = false } = {}) {
  const fullPath = withBasePath(path);
  if (replace) window.history.replaceState({}, '', fullPath);
  else window.history.pushState({}, '', fullPath);
  syncTableFromPath(window.location.pathname);
  page.value = getPageForPath(window.location.pathname);
  if (page.value === 'admin') await loadAdminData();
  else if (page.value === 'settings') await loadSettings();
  else if (page.value === 'view' || page.value === 'edit') await loadRecords();
}

function setRoute(path, { replace = false } = {}) {
  const fullPath = withBasePath(path);
  if (replace) window.history.replaceState({}, '', fullPath);
  else window.history.pushState({}, '', fullPath);
  syncTableFromPath(window.location.pathname);
  page.value = getPageForPath(window.location.pathname);
}

async function resolveRoute() {
  const path = getRelativePath(window.location.pathname);
  if (path === '/login') {
    setRoute('/login');
    return;
  }
  if (path === '/reset-password') {
    setRoute('/reset-password');
    return;
  }
  if (path === '/admin' || path === '/settings') {
    if (!authUser.value.isAdministrator) {
      setRoute('/');
      await loadRecords();
      return;
    }
    setRoute(path);
    if (path === '/settings') await loadSettings();
    else await loadAdminData();
    return;
  }

  if (path === '/edit/characters' || path === '/edit/locations' || path === '/edit/sessions') {
    if (!authUser.value?.canWrite) {
      setRoute('/');
      await loadRecords();
      return;
    }

    setRoute(path);
    await loadRecords();
    return;
  }

  if (path === '/' || path === '/character' || path === '/location' || path === '/sessions' || path === '/view' || path.startsWith('/view/')) {
    setRoute(path === '/view' ? '/' : `${path}${window.location.search}`);
    await loadRecords();
    return;
  }

  setRoute('/');
  await loadRecords();
}

async function navigateFromUser(path) {
  if ((path === '/admin' || path === '/settings') && !authUser.value?.isAdministrator) return;
  userMenuOpen.value = false;
  await navigate(path);
}

async function navigateFromMenu(path) {
  if (path === '/admin' && !authUser.value?.isAdministrator) return;
  if ((path === '/edit/characters' || path === '/edit/sessions') && !canWrite.value) return;
  await navigate(path);
}

function updateSelectedEntity(resource, id) {
  const path = resource === 'characters' ? '/character' : '/location';
  const nextPath = id === null ? path : entityPath(resource, id);
  window.history.replaceState({}, '', withBasePath(nextPath));
}

function isPlainLeftClick(event) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

async function navigateFromLink(event, path, options = {}) {
  if (!isPlainLeftClick(event)) return;

  const { requireAdmin = false, requireWrite = false } = options;
  if (requireAdmin && !authUser.value?.isAdministrator) {
    event.preventDefault();
    return;
  }

  if (requireWrite && !canWrite.value) {
    event.preventDefault();
    return;
  }

  event.preventDefault();
  await navigate(path);
}

/*
 * Keep route changes explicit so loading a page never starts another auth
 * initialization cycle.
 */
function legacyNavigate(path) {
  window.history.pushState({}, '', path);
  page.value = path === '/admin' ? 'admin' : 'view';
  if (path === '/admin') loadAdminData();
  else loadRecords();
}

async function loadRecords() {
  const visibleTables = allowedTableNamesForPage(page.value).map((name) => [name, tableDefinitions[name]]);
  if (!visibleTables.some(([name]) => name === tableName.value)) {
    tableName.value = visibleTables[0]?.[0] || defaultDatabaseTableName;
  }
  if (!tableName.value) {
    records.value = [];
    return;
  }
  loading.value = true;
  try {
    const response = await fetch(apiUrl(tableName.value), { credentials: 'same-origin' });
    if (response.status === 401) {
      authenticated.value = false;
      return;
    }
    if (!response.ok) throw new Error('Unable to load records.');
    records.value = await response.json();
    await loadOptionLookups();
    await loadLinkedViewData();
  } catch (error) {
    message.value = { severity: 'error', text: error.message };
  } finally {
    loading.value = false;
  }
}

function clearLinkedViewData() {
  relatedCharacters.value = [];
  relatedLocations.value = [];
  relatedReputation.value = [];
  relatedCharacterDetails.value = [];
  relatedCharacterNotes.value = [];
  relatedLocationNotes.value = [];
}

async function loadLinkedViewData() {
  if (!(page.value === 'view' && ['characters', 'locations'].includes(tableName.value))) {
    clearLinkedViewData();
    return;
  }

  const [charactersResponse, locationsResponse, reputationResponse, detailsResponse, characterNotesResponse, locationNotesResponse] = await Promise.all([
    fetch(apiUrl('characters'), { credentials: 'same-origin' }),
    fetch(apiUrl('locations'), { credentials: 'same-origin' }),
    fetch(apiUrl('reputation'), { credentials: 'same-origin' }),
    fetch(apiUrl('characterdetails'), { credentials: 'same-origin' }),
    fetch(apiUrl('characternotes'), { credentials: 'same-origin' }),
    fetch(apiUrl('locationnotes'), { credentials: 'same-origin' })
  ]);

  if (!charactersResponse.ok || !locationsResponse.ok || !reputationResponse.ok || !detailsResponse.ok || !characterNotesResponse.ok || !locationNotesResponse.ok) {
    throw new Error('Unable to load linked view data.');
  }

  relatedCharacters.value = await charactersResponse.json();
  relatedLocations.value = await locationsResponse.json();
  relatedReputation.value = await reputationResponse.json();
  relatedCharacterDetails.value = await detailsResponse.json();
  relatedCharacterNotes.value = await characterNotesResponse.json();
  relatedLocationNotes.value = await locationNotesResponse.json();

  const requestedIdValue = new URLSearchParams(window.location.search).get('id');
  const requestedId = requestedIdValue && /^\d+$/.test(requestedIdValue) ? Number(requestedIdValue) : null;
  if (tableName.value === 'characters') {
    const firstCharacterId = relatedCharacters.value[0]?.id ?? null;
    if (requestedId !== null) {
      selectedCharacterId.value = relatedCharacters.value.some((character) => character.id === requestedId) ? requestedId : null;
      if (selectedCharacterId.value === null) message.value = { severity: 'error', text: 'Character not found.' };
    } else if (!selectedCharacterId.value || !relatedCharacters.value.some((character) => Number(character.id) === Number(selectedCharacterId.value))) {
      selectedCharacterId.value = firstCharacterId;
    }
  }

  if (tableName.value === 'locations') {
    const firstLocationId = relatedLocations.value[0]?.id ?? null;
    if (requestedId !== null) {
      selectedLocationId.value = relatedLocations.value.some((location) => location.id === requestedId) ? requestedId : null;
      if (selectedLocationId.value === null) message.value = { severity: 'error', text: 'Location not found.' };
    } else if (!selectedLocationId.value || !relatedLocations.value.some((location) => Number(location.id) === Number(selectedLocationId.value))) {
      selectedLocationId.value = firstLocationId;
    }
  }
}

async function initializeAuth() {
  try {
    basePath.value = detectBasePathFromLocation();
    const appNameResponse = await fetch(apiUrl('auth/appname'));
    if (appNameResponse.ok) {
      appName.value = (await appNameResponse.json()).appName;
      document.title = appName.value;
    }

    const currentRelativePath = getRelativePath(window.location.pathname);
    const queryReturn = new URLSearchParams(window.location.search).get('return');
    const requestedPath = currentRelativePath === '/login' ? queryReturn : `${currentRelativePath}${window.location.search}`;
    returnPath.value = requestedPath && (/^\/(?:character|location)\?id=\d+$/.test(requestedPath) || ['/admin', '/settings'].includes(requestedPath))
      ? requestedPath
      : '/';
    const response = await fetch(apiUrl('auth/me'), { credentials: 'same-origin' });
    if (response.ok) {
      const result = await response.json();
      authUser.value = result.user;
      authenticated.value = true;
      if (authUser.value.mustResetPassword) {
        setRoute('/reset-password');
      } else if (pathWithBase('/login') === window.location.pathname) {
        setRoute('/');
        await resolveRoute();
      } else {
        await resolveRoute();
      }
    } else {
      page.value = 'login';
      if (window.location.pathname !== pathWithBase('/login')) {
        window.history.replaceState({}, '', `${withBasePath('/login')}?return=${encodeURIComponent(returnPath.value)}`);
      }
    }
  } finally {
    authLoading.value = false;
  }
}

function pathWithBase(path) {
  return withBasePath(path);
}

async function resetPassword() {
  resetError.value = null;
  if (!resetForm.value.currentPassword) {
    resetError.value = 'Current password is required.';
    return;
  }
  if (resetForm.value.password !== resetForm.value.confirmation) {
    resetError.value = 'Passwords do not match.';
    return;
  }
  resetLoading.value = true;
  try {
    const response = await fetch(apiUrl('auth/reset-password'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: resetForm.value.currentPassword, password: resetForm.value.password })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Unable to reset password.');
    authUser.value = { ...authUser.value, mustResetPassword: false };
    resetForm.value = { currentPassword: '', password: '', confirmation: '' };
    await navigate('/', { replace: true });
  } catch (error) {
    resetError.value = error.message;
  } finally {
    resetLoading.value = false;
  }
}

async function loadAdminData() {
  const [usersResponse, settingResponse] = await Promise.all([
    fetch(apiUrl('admin/users')), fetch(apiUrl('admin/settings/appname'))
  ]);
  if (!usersResponse.ok || !settingResponse.ok) throw new Error('Unable to load administrator data.');
  adminUsers.value = await usersResponse.json();
  const versionsResponse = await fetch(apiUrl('admin/settings/versions'));
  if (versionsResponse.ok) {
    versions.value = await versionsResponse.json();
  }
  if (selectedAdminUserId.value !== null) {
    const selectedUser = adminUsers.value.find((user) => user.id === selectedAdminUserId.value);
    if (selectedUser) {
      selectedAdminUserForm.value = {
        name: selectedUser.name || '',
        email: selectedUser.email || '',
        username: selectedUser.username || '',
        password: '',
        canWrite: Boolean(selectedUser.canWrite),
        isAdministrator: Boolean(selectedUser.isAdministrator),
        mustResetPassword: Boolean(selectedUser.mustResetPassword)
      };
    } else {
      selectedAdminUserId.value = null;
    }
  }
  appNameForm.value = (await settingResponse.json()).appName;
}

async function loadSettings() {
  try {
    const [baseResponse, proxyResponse] = await Promise.all([
      fetch(apiUrl('admin/settings/baseurl')),
      fetch(apiUrl('admin/settings/trusted-proxies'))
    ]);
    if (!baseResponse.ok || !proxyResponse.ok) throw new Error('Unable to load settings.');
    const base = await baseResponse.json();
    const proxies = await proxyResponse.json();
    baseUrlForm.value = base.baseUrl;
    baseUrlLocked.value = base.locked;
    baseUrlSource.value = base.source;
    trustedProxiesForm.value = proxies.trustedProxies;
    trustedProxiesLocked.value = proxies.locked;
    trustedProxiesSource.value = proxies.source;
  } catch (error) {
    message.value = { severity: 'error', text: error.message };
  }
}

async function saveSetting(endpoint, body, successMessage) {
  try {
    const response = await fetch(apiUrl(`admin/settings/${endpoint}`), {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to save settings.');
    message.value = { severity: 'success', text: successMessage };
    await loadSettings();
  } catch (error) {
    message.value = { severity: 'error', text: error.message };
  }
}

async function saveAppName() {
  const response = await fetch(apiUrl('admin/settings/appname'), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appName: appNameForm.value })
  });
  if (!response.ok) throw new Error('Unable to save application name.');
  appName.value = appNameForm.value;
  document.title = appName.value;
}

async function createUser() {
  const response = await fetch(apiUrl('admin/users'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newUser.value)
  });
  if (!response.ok) throw new Error('Unable to create user.');
  newUser.value = { name: '', email: '', username: '', password: '', canWrite: false, isAdministrator: false, mustResetPassword: true };
  await loadAdminData();
}

async function updateUser(user) {
  const response = await fetch(`${apiUrl('admin/users')}/${user.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ canWrite: user.canWrite, isAdministrator: user.isAdministrator, mustResetPassword: user.mustResetPassword })
  });
  if (!response.ok) throw new Error('Unable to update user.');
}

function selectAdminUser(event) {
  const id = Number(event.target.value);
  if (!Number.isInteger(id)) {
    selectedAdminUserId.value = null;
    return;
  }

  const user = adminUsers.value.find((entry) => entry.id === id);
  if (!user) {
    selectedAdminUserId.value = null;
    return;
  }

  selectedAdminUserId.value = id;
  selectedAdminUserForm.value = {
    name: user.name || '',
    email: user.email || '',
    username: user.username || '',
    password: '',
    canWrite: Boolean(user.canWrite),
    isAdministrator: Boolean(user.isAdministrator),
    mustResetPassword: Boolean(user.mustResetPassword)
  };
}

async function saveSelectedAdminUser() {
  if (selectedAdminUserId.value === null) return;
  const payload = {
    name: selectedAdminUserForm.value.name,
    email: selectedAdminUserForm.value.email,
    username: selectedAdminUserForm.value.username || null,
    canWrite: selectedAdminUserForm.value.canWrite,
    isAdministrator: selectedAdminUserForm.value.isAdministrator,
    mustResetPassword: selectedAdminUserForm.value.mustResetPassword
  };
  if (selectedAdminUserForm.value.password) {
    payload.password = selectedAdminUserForm.value.password;
  }
  const response = await fetch(`${apiUrl('admin/users')}/${selectedAdminUserId.value}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error('Unable to update user.');
  selectedAdminUserForm.value.password = '';
  await loadAdminData();
}

async function deleteUser(user) {
  if (!window.confirm(`Delete ${user.email}?`)) return;
  const response = await fetch(`${apiUrl('admin/users')}/${user.id}`, { method: 'DELETE' });
  if (!response.ok) throw new Error('Unable to delete user.');
  if (selectedAdminUserId.value === user.id) {
    selectedAdminUserId.value = null;
  }
  await loadAdminData();
}

async function login() {
  loginError.value = null;
  try {
    const response = await fetch(apiUrl('auth/login'), {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(loginForm.value)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Unable to sign in.');
    authUser.value = result.user;
    authenticated.value = true;
    loginForm.value.password = '';
    if (authUser.value.mustResetPassword) {
      setRoute('/reset-password');
    } else {
      const requiresAdmin = ['/admin', '/settings'].includes(returnPath.value);
      await navigate(requiresAdmin && !authUser.value.isAdministrator ? '/' : returnPath.value, { replace: true });
    }
  } catch (error) {
    loginError.value = error.message;
  }
}

async function logout() {
  userMenuOpen.value = false;
  await fetch(apiUrl('auth/logout'), { method: 'POST', credentials: 'same-origin' });
  authenticated.value = false;
  authUser.value = null;
  records.value = [];
  returnPath.value = '/';
  setRoute('/login');
}

async function openChangePassword() {
  userMenuOpen.value = false;
  resetError.value = null;
  resetForm.value = { currentPassword: '', password: '', confirmation: '' };
  await navigate('/reset-password');
}

watch(tableName, () => {
  form.value = emptyForm(definition.value);
  editingId.value = null;
  showEditorForm.value = false;
  sessionLocationIds.value = [];
  sessionCharacterIds.value = [];
  characterFilter.value = '';
  resetCharacterDetailsState();
  if (authenticated.value && !isAdminPage.value) loadRecords();
});

function startAddRecord() {
  if (!canWrite.value) return;
  editingId.value = null;
  form.value = emptyForm(definition.value);
  sessionLocationIds.value = [];
  sessionCharacterIds.value = [];
  if (tableName.value === 'characters') {
    resetCharacterDetailsState();
  }
  showEditorForm.value = true;
}

async function openCreateForCurrentView() {
  if (!canWrite.value || !canEditCurrentTable.value) return;
  if (page.value === 'view') {
    await navigate(tablePagePath(tableName.value, 'edit'));
  }
  startAddRecord();
}

async function saveRecord() {
  if (!canWrite.value || !canEditCurrentTable.value) return;
  const payload = {};
  definition.value.fields.forEach((field) => {
    if (field.name === 'id' || field.readonly) return;
    const value = form.value[field.name];
    payload[field.name] = field.type === 'number' ? (value === '' ? null : Number(value)) : (value === '' ? null : value);
  });
  if (tableName.value === 'sessionnotes') {
    payload.locationIds = sessionLocationIds.value;
    payload.characterIds = sessionCharacterIds.value;
  }
  try {
    const existingEditingId = editingId.value;
    const response = await fetch(editingId.value === null ? apiUrl(tableName.value) : `${apiUrl(tableName.value)}/${editingId.value}`, {
      method: editingId.value === null ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Unable to save record.');
    }
    const record = await response.json().catch(() => ({}));
    if (tableName.value === 'characters') {
      const characterId = Number(record.id ?? existingEditingId);
      if (Number.isInteger(characterId)) {
        await saveCharacterDetailsForCharacter(characterId);
      }
    }
    message.value = { severity: 'success', text: existingEditingId === null ? 'Record created.' : 'Record updated.' };
    form.value = emptyForm(definition.value);
    editingId.value = null;
    showEditorForm.value = false;
    resetCharacterDetailsState();
    await loadRecords();
  } catch (error) {
    message.value = { severity: 'error', text: error.message };
  }
}

function editRecord(record) {
  if (!canWrite.value || !canEditCurrentTable.value) return;
  editingId.value = record.id;
  form.value = Object.fromEntries(editableFields(definition.value).map((field) => [field.name, formatValue(record[field.name])]));
  if (tableName.value === 'sessionnotes') {
    sessionLocationIds.value = [...(record.locationIds || [])];
    sessionCharacterIds.value = [...(record.characterIds || [])];
  }
  if (tableName.value === 'characters') {
    const characterId = Number(record.id);
    if (Number.isInteger(characterId)) {
      loadCharacterDetailsForCharacter(characterId).catch((error) => {
        message.value = { severity: 'error', text: error.message };
      });
    }
  }
  showEditorForm.value = true;
}

async function editRecordFromView(record) {
  if (!canWrite.value || !canEditCurrentTable.value) return;
  await navigate(tablePagePath(tableName.value, 'edit'));
  editRecord(record);
}

async function deleteRecord(id) {
  if (!canWrite.value || !canEditCurrentTable.value || !window.confirm('Delete this record?')) return;
  try {
    const response = await fetch(`${apiUrl(tableName.value)}/${id}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Unable to delete record.');
    await loadRecords();
  } catch (error) {
    message.value = { severity: 'error', text: error.message };
  }
}

function cancelEdit() {
  editingId.value = null;
  form.value = emptyForm(definition.value);
  showEditorForm.value = false;
  resetCharacterDetailsState();
}

onMounted(() => {
  window.addEventListener('popstate', () => {
    page.value = getPageForPath(window.location.pathname);
    syncTableFromPath(window.location.pathname);
    if (authenticated.value && (page.value === 'view' || page.value === 'edit')) loadRecords();
    if (authenticated.value && page.value === 'admin' && authUser.value?.isAdministrator) loadAdminData();
    if (authenticated.value && page.value === 'settings' && authUser.value?.isAdministrator) loadSettings();
  });
  initializeAuth();
});
</script>

<template>
  <v-app>
    <v-main>
      <v-container v-if="authLoading" class="py-10 text-center">Checking session...</v-container>

      <v-container v-else-if="!authenticated" class="py-10">
        <v-card class="auth-card mx-auto" elevation="2">
          <v-card-title>Sign in to {{ appName }}</v-card-title>
          <v-card-text>
            <v-alert v-if="loginError" type="error" variant="tonal" class="mb-4">{{ loginError }}</v-alert>
            <v-form @submit.prevent="login">
              <v-text-field v-model="loginForm.identifier" label="Email or username" required autocomplete="username" variant="outlined" class="mb-3" />
              <v-text-field v-model="loginForm.password" label="Password" required type="password" autocomplete="current-password" variant="outlined" class="mb-4" />
              <v-btn color="primary" type="submit">Sign in</v-btn>
            </v-form>
          </v-card-text>
        </v-card>
      </v-container>

      <v-container v-else-if="page === 'reset-password'" class="py-10">
        <v-card class="auth-card mx-auto" elevation="2">
          <v-card-title>Reset your password</v-card-title>
          <v-card-text>
            <p class="text-medium-emphasis mb-4">
              {{ authUser?.mustResetPassword ? 'A password reset is required before you can continue.' : 'Update your password.' }}
            </p>
            <v-alert v-if="resetError" type="error" variant="tonal" class="mb-4">{{ resetError }}</v-alert>
            <v-form @submit.prevent="resetPassword">
              <v-text-field
                v-model="resetForm.currentPassword"
                label="Current password"
                required
                type="password"
                autocomplete="current-password"
                variant="outlined"
                class="mb-3"
              />
              <v-text-field v-model="resetForm.password" label="New password" required minlength="8" type="password" autocomplete="new-password" variant="outlined" class="mb-3" />
              <v-text-field v-model="resetForm.confirmation" label="Confirm new password" required minlength="8" type="password" autocomplete="new-password" variant="outlined" class="mb-4" />
              <v-btn color="primary" type="submit" :loading="resetLoading">{{ resetLoading ? 'Saving...' : 'Reset password' }}</v-btn>
            </v-form>
          </v-card-text>
        </v-card>
      </v-container>

      <template v-else>
        <v-app-bar color="primary">
          <template #prepend>
            <v-btn icon="mdi-menu" variant="text" color="white" :aria-label="menuOpen ? 'Close navigation' : 'Open navigation'" :aria-expanded="menuOpen" aria-controls="main-navigation" @click="menuOpen = !menuOpen" />
          </template>
          <v-btn
            variant="text"
            color="white"
            class="text-none font-weight-bold"
            :href="routeHref('/')"
            @click="navigateFromLink($event, '/')"
          >
            {{ appName }}
          </v-btn>
          <v-spacer />
          <div class="d-flex align-center ga-2">
            <v-menu v-model="userMenuOpen" location="bottom end" offset="8">
              <template #activator="{ props }">
                <v-btn v-bind="props" variant="text" color="white" class="text-none">
                  {{ authUser?.name || authUser?.email }}
                  <v-icon end icon="mdi-chevron-down" />
                </v-btn>
              </template>
              <v-list density="comfortable">
                <v-list-item v-if="authUser?.isAdministrator" title="Settings" prepend-icon="mdi-cog" :href="routeHref('/settings')" @click="navigateFromLink($event, '/settings', { requireAdmin: true })" />
                <v-list-item title="Change password" prepend-icon="mdi-key" @click="openChangePassword" />
                <v-list-item title="Sign out" prepend-icon="mdi-logout" @click="logout" />
              </v-list>
            </v-menu>
            <v-btn
              :icon="mode === 'light' ? 'mdi-weather-night' : 'mdi-weather-sunny'"
              variant="text"
              color="white"
              :title="`Switch to ${mode === 'light' ? 'dark' : 'light'} mode`"
              @click="$emit('toggle-mode')"
            />
          </div>
        </v-app-bar>

        <v-navigation-drawer
          id="main-navigation"
          :model-value="mobile ? menuOpen : true"
          :permanent="!mobile"
          :temporary="mobile"
          :rail="!mobile"
          :expanded="!mobile && menuOpen"
          :scrim="mobile"
          disable-resize-watcher
          disable-route-watcher
          location="left"
          @update:model-value="menuOpen = $event"
        >
          <div v-if="menuOpen" class="d-flex justify-end pa-2">
            <v-btn icon="mdi-close" variant="text" aria-label="Close navigation" @click="menuOpen = false" />
          </div>
          <v-list nav density="comfortable">
            <v-list-item
              title="Character"
              aria-label="View character"
              prepend-icon="mdi-account"
              :href="routeHref('/character')"
              @click="navigateFromLink($event, '/character')"
            />
            <v-list-item
              title="Location"
              aria-label="View location"
              prepend-icon="mdi-map-marker"
              :href="routeHref('/location')"
              @click="navigateFromLink($event, '/location')"
            />
            <v-list-item
              title="Sessions"
              aria-label="View sessions"
              prepend-icon="mdi-notebook"
              :href="routeHref('/sessions')"
              @click="navigateFromLink($event, '/sessions')"
            />
            <template v-if="canWrite">
              <v-divider class="my-2" />
              <v-list-subheader v-if="mobile || menuOpen">Edit</v-list-subheader>
              <v-list-item
                title="Character"
                aria-label="Edit character"
                prepend-icon="mdi-account-edit"
                :href="routeHref('/edit/characters')"
                @click="navigateFromLink($event, '/edit/characters', { requireWrite: true })"
              />
              <v-list-item
                title="Location"
                aria-label="Edit location"
                prepend-icon="mdi-map-marker-outline"
                :href="routeHref('/edit/locations')"
                @click="navigateFromLink($event, '/edit/locations', { requireWrite: true })"
              />
              <v-list-item
                title="Sessions"
                aria-label="Edit sessions"
                prepend-icon="mdi-notebook-edit"
                :href="routeHref('/edit/sessions')"
                @click="navigateFromLink($event, '/edit/sessions', { requireWrite: true })"
              />
            </template>
            <v-list-item
              v-if="authUser?.isAdministrator"
              title="Admin"
              aria-label="Administration"
              prepend-icon="mdi-shield-account"
              :href="routeHref('/admin')"
              @click="navigateFromLink($event, '/admin', { requireAdmin: true })"
            />
          </v-list>
        </v-navigation-drawer>

        <v-container v-if="page === 'view' || page === 'edit'" class="py-6">
          <input
            ref="imageFileInput"
            type="file"
            accept="image/jpeg,image/png"
            class="d-none"
            @change="uploadEntityImage"
          />

          <v-card v-if="page === 'edit' && canWrite && canEditCurrentTable && showEditorForm" class="mb-4">
            <v-card-title>{{ editingId === null ? 'Add' : 'Edit' }} {{ definition.label }}</v-card-title>
            <v-card-text>
              <div v-if="['characters', 'locations'].includes(tableName)" class="mb-4">
                <template v-if="editingId !== null">
                  <div class="d-flex align-center flex-wrap ga-3">
                    <a v-if="imageExists" :href="imageUrl" target="_blank" rel="noopener noreferrer" aria-label="View full-size image">
                      <v-img :src="imageUrl" width="120" height="120" cover class="entity-image-thumbnail" />
                    </a>
                    <v-btn variant="outlined" prepend-icon="mdi-image-plus" @click="chooseEntityImage">
                      {{ imageExists ? 'Replace image' : 'Upload image' }}
                    </v-btn>
                  </div>
                  <div class="text-caption mt-2">Images are saved immediately.</div>
                </template>
                <div v-else class="text-caption">Save this record before uploading an image.</div>
              </div>
              <v-form @submit.prevent="saveRecord">
                <v-row>
                  <v-col v-for="field in editableFields(definition)" :key="field.name" cols="12" :md="field.multiline ? 12 : 4">
                    <v-textarea
                      v-if="field.multiline"
                      v-model="form[field.name]"
                      :label="field.label"
                      :required="field.required"
                      rows="3"
                      variant="outlined"
                    />
                    <v-text-field
                      v-else-if="!usesSelectField(field)"
                      v-model="form[field.name]"
                      :label="field.label"
                      :required="field.required"
                      :type="field.type || 'text'"
                      variant="outlined"
                    />
                    <v-select
                      v-else
                      v-model="form[field.name]"
                      :label="field.label"
                      :required="field.required"
                      :items="getFieldOptions(field)"
                      clearable
                      variant="outlined"
                    />
                  </v-col>
                  <template v-if="showCharacterDetailsFields">
                    <template v-for="group in [{ title: 'Character Stats', fields: characterStatFields }, { title: 'Character Details', fields: otherCharacterDetailFields }]" :key="group.title">
                      <v-col cols="12">
                        <div class="text-subtitle-1">{{ group.title }}</div>
                      </v-col>
                      <v-col v-for="field in group.fields" :key="`character-details-${field.name}`" cols="12" :md="field.multiline ? 12 : 4">
                        <v-textarea
                          v-if="field.multiline"
                          v-model="characterDetailsForm[field.name]"
                          :label="field.label"
                          :required="field.required"
                          rows="3"
                          variant="outlined"
                        />
                        <v-text-field
                          v-else-if="!usesSelectField(field)"
                          v-model="characterDetailsForm[field.name]"
                          :label="field.label"
                          :required="field.required"
                          :type="field.type || 'text'"
                          variant="outlined"
                        />
                        <v-select
                          v-else
                          v-model="characterDetailsForm[field.name]"
                          :label="field.label"
                          :required="field.required"
                          :items="getFieldOptions(field)"
                          clearable
                          variant="outlined"
                        />
                      </v-col>
                    </template>
                  </template>
                  <template v-if="tableName === 'sessionnotes'">
                    <v-col cols="12" md="6">
                      <v-autocomplete v-model="sessionLocationIds" label="Locations of interest" :items="optionLocations.map((entry) => ({ title: `${entry.id}: ${entry.name || '(unnamed)'}`, value: entry.id }))" multiple chips closable-chips variant="outlined" />
                    </v-col>
                    <v-col cols="12" md="6">
                      <v-autocomplete v-model="sessionCharacterIds" label="Entities encountered" :items="optionCharacters.map((entry) => ({ title: `${entry.id}: ${entry.name || '(unnamed)'}`, value: entry.id }))" multiple chips closable-chips variant="outlined" />
                    </v-col>
                    <v-col cols="12" class="pt-0 text-caption">Notes support Markdown. Unambiguous character and location names are linked automatically when viewed.</v-col>
                  </template>
                </v-row>
                <div class="d-flex ga-3">
                  <v-btn color="primary" type="submit">{{ editingId === null ? 'Create' : 'Save' }}</v-btn>
                  <v-btn v-if="editingId !== null" variant="tonal" @click="cancelEdit">Cancel</v-btn>
                </div>
              </v-form>
            </v-card-text>
          </v-card>

          <v-card>
            <v-card-title>{{ definition.label }}</v-card-title>
            <v-card-text>
              <v-text-field
                v-if="page === 'edit' && tableName === 'characters'"
                v-model="characterFilter"
                label="Filter characters"
                placeholder="Search by ID, name, type, role, location, or affiliation"
                variant="outlined"
                clearable
                class="mb-4"
              />
              <v-progress-linear v-if="loading" indeterminate class="mb-4" />
              <template v-else>
                <template v-if="page === 'view' && tableName === 'characters'">
                  <v-select
                    v-model="selectedCharacterId"
                    :items="characterSelectItems"
                    label="Character"
                    variant="outlined"
                    class="mb-4"
                    clearable
                    hide-details
                    @update:model-value="updateSelectedEntity('characters', $event)"
                  />
                  <v-card v-if="selectedCharacter" variant="tonal" class="mb-4">
                    <v-card-title class="d-flex align-start justify-space-between ga-4">
                      <span>{{ selectedCharacter.name || `Character #${selectedCharacter.id}` }}</span>
                      <div class="d-flex flex-column align-end ga-2 entity-image-actions">
                        <a v-if="imageExists" :href="imageUrl" target="_blank" rel="noopener noreferrer" aria-label="View full-size character image">
                          <v-img :src="imageUrl" width="120" height="120" cover class="entity-image-thumbnail" />
                        </a>
                        <v-btn v-if="canWrite" size="small" variant="outlined" prepend-icon="mdi-image-plus" @click="chooseEntityImage">
                          {{ imageExists ? 'Replace image' : 'Upload image' }}
                        </v-btn>
                      </div>
                    </v-card-title>
                    <v-card-text>
                      <div>Type: {{ formatValue(selectedCharacter.type) || 'n/a' }}</div>
                      <div>Affiliation: {{ relatedCharacters.find((entry) => Number(entry.id) === Number(selectedCharacter.affiliation))?.name || 'None' }}</div>
                      <div>Location: {{ relatedLocations.find((entry) => Number(entry.id) === Number(selectedCharacter.location))?.name || 'None' }}</div>
                      <div>Character Stats: {{ selectedCharacterDetails ? characterStatFields.map((field) => `${field.label}: ${formatValue(selectedCharacterDetails[field.name])}`).join(' · ') : 'None' }}</div>
                      <div>Details: {{ selectedCharacterDetails ? otherCharacterDetailFields.map((field) => `${field.label}: ${formatValue(selectedCharacterDetails[field.name])}`).join(' · ') : 'None' }}</div>
                      <div>
                        Reputation:
                        <template v-if="selectedCharacterReputationSummary.length">
                          <div v-for="entry in selectedCharacterReputationSummary" :key="`reputation-summary-${entry.targetId}`" class="pl-4 d-flex align-center ga-2">
                            <v-btn variant="text" color="primary" @click="openReputationEntryDetails(entry.targetId)">
                              {{ entry.targetName }}: {{ entry.score }} ({{ entry.descriptor }})
                            </v-btn>
                          </div>
                        </template>
                        <template v-else>
                          None
                        </template>
                      </div>
                      <div>Notes: {{ selectedCharacterNotes.length ? selectedCharacterNotes.map((entry) => entry.note).join(' | ') : 'None' }}</div>
                    </v-card-text>
                    <v-card-actions v-if="canWrite">
                      <v-btn variant="outlined" @click="goToEditCharacterFromView">Edit selected character</v-btn>
                    </v-card-actions>
                  </v-card>
                  <v-card v-if="canWrite && selectedCharacter" class="mb-4">
                    <v-card-actions>
                      <v-btn color="primary" variant="outlined" @click="openCharacterNoteDialog">Add note</v-btn>
                    </v-card-actions>
                  </v-card>
                  <v-card v-if="canWrite && selectedCharacter">
                    <v-card-actions>
                      <v-btn color="primary" variant="outlined" @click="openReputationDialog">Add reputation entry</v-btn>
                    </v-card-actions>
                  </v-card>
                  <v-card v-if="selectedCharacter && selectedReputationEntries.length" class="mb-4">
                    <v-card-title>
                      Reputation entries for
                      {{ relatedCharacters.find((entry) => Number(entry.id) === Number(selectedReputationTargetId))?.name || `Character #${selectedReputationTargetId}` }}
                    </v-card-title>
                    <v-card-text>
                      <v-row v-for="entry in selectedReputationEntries" :key="`selected-reputation-${entry.id}`" class="mb-2">
                        <v-col cols="12" md="3">
                          <v-text-field v-model="entry.adjustment" label="Adjustment" type="number" variant="outlined" hide-details />
                        </v-col>
                        <v-col cols="12" md="7">
                          <v-text-field v-model="entry.note" label="Note" variant="outlined" hide-details />
                        </v-col>
                        <v-col cols="12" md="2" class="d-flex ga-2 justify-end">
                          <v-btn v-if="canWrite" size="small" color="primary" variant="outlined" @click="updateReputationEntry(entry)">Save</v-btn>
                          <v-btn v-if="canWrite" size="small" color="error" variant="text" @click="deleteReputationEntry(entry.id)">Delete</v-btn>
                        </v-col>
                      </v-row>
                    </v-card-text>
                  </v-card>
                </template>
                <template v-else-if="page === 'view' && tableName === 'locations'">
                  <v-select
                    v-model="selectedLocationId"
                    :items="locationSelectItems"
                    label="Location"
                    variant="outlined"
                    class="mb-4"
                    clearable
                    hide-details
                    @update:model-value="updateSelectedEntity('locations', $event)"
                  />
                  <v-card v-if="selectedLocation" variant="tonal" class="mb-4">
                    <v-card-title class="d-flex align-start justify-space-between ga-4">
                      <span>{{ selectedLocation.name || `Location #${selectedLocation.id}` }}</span>
                      <div class="d-flex flex-column align-end ga-2 entity-image-actions">
                        <a v-if="imageExists" :href="imageUrl" target="_blank" rel="noopener noreferrer" aria-label="View full-size location image">
                          <v-img :src="imageUrl" width="120" height="120" cover class="entity-image-thumbnail" />
                        </a>
                        <v-btn v-if="canWrite" size="small" variant="outlined" prepend-icon="mdi-image-plus" @click="chooseEntityImage">
                          {{ imageExists ? 'Replace image' : 'Upload image' }}
                        </v-btn>
                      </div>
                    </v-card-title>
                    <v-card-text>
                      <div>Affiliation: {{ selectedLocationResidents.length ? selectedLocationResidents.map((entry) => formatValue(entry.name) || '(unnamed)').join(' | ') : 'None' }}</div>
                      <div v-if="selectedLocationParent">Parent: {{ formatValue(selectedLocationParent.name) || '(unnamed)' }}</div>
                      <div>Reputation: {{ relatedReputation.filter((entry) => selectedLocationResidents.some((resident) => Number(resident.id) === Number(entry.characterId) || Number(resident.id) === Number(entry.targetId))).length }} linked entries</div>
                      <div>Details: {{ formatValue(selectedLocation.description) || 'None' }}</div>
                      <div>Notes: {{ selectedLocationNotes.length ? selectedLocationNotes.map((entry) => entry.note).join(' | ') : 'None' }}</div>
                    </v-card-text>
                    <v-card-actions v-if="canWrite">
                      <v-btn variant="outlined" @click="goToEditLocationFromView">Edit selected location</v-btn>
                    </v-card-actions>
                  </v-card>
                  <v-card v-if="canWrite && selectedLocation">
                    <v-card-actions>
                      <v-btn color="primary" variant="outlined" @click="openLocationNoteDialog">Add note</v-btn>
                    </v-card-actions>
                  </v-card>
                </template>
                <template v-else-if="page === 'view' && tableName === 'sessionnotes'">
                  <v-card v-for="entry in renderedSessions" :key="`session-note-${entry.id}`" variant="tonal" class="mb-4">
                    <v-card-title>{{ formatValue(entry.createdAt) }}</v-card-title>
                    <v-card-text>
                      <div v-if="entry.notes" class="session-markdown" v-html="entry.rendered.html" />
                      <div v-else>No notes.</div>
                      <div class="mt-3"><strong>Locations of interest:</strong>
                        <template v-if="entry.rendered.locations.length">
                          <span v-for="location in entry.rendered.locations" :key="`session-${entry.id}-location-${location.id}`" class="ml-2">
                            <a :href="withBasePath(entityPath('locations', location.id))">{{ location.name || `Location #${location.id}` }}</a>
                          </span>
                        </template>
                        <span v-else> None</span>
                      </div>
                      <div><strong>Entities encountered:</strong>
                        <template v-if="entry.rendered.characters.length">
                          <span v-for="character in entry.rendered.characters" :key="`session-${entry.id}-character-${character.id}`" class="ml-2">
                            <a :href="withBasePath(entityPath('characters', character.id))">{{ character.name || `Character #${character.id}` }}</a>
                          </span>
                        </template>
                        <span v-else> None</span>
                      </div>
                    </v-card-text>
                    <v-card-actions v-if="canWrite">
                      <v-btn size="small" variant="outlined" @click="editRecordFromView(entry)">Edit</v-btn>
                    </v-card-actions>
                  </v-card>
                  <v-alert v-if="!records.length" type="info" variant="tonal">No records found.</v-alert>
                </template>

                <v-list v-else-if="tableName !== 'sessionnotes' && filteredRecords.length" lines="two">
                  <v-list-item v-for="record in filteredRecords" :key="record.id">
                    <template #title>
                      {{ definition.fields.map((field) => `${field.label}: ${formatValue(record[field.name])}`).join(' · ') }}
                    </template>
                    <template #append>
                      <div class="d-flex ga-2">
                        <v-btn
                          v-if="canWrite && canEditCurrentTable"
                          size="small"
                          variant="outlined"
                          @click="page === 'view' ? editRecordFromView(record) : editRecord(record)"
                        >
                          Edit
                        </v-btn>
                        <v-btn
                          v-if="page === 'edit' && canWrite && canEditCurrentTable"
                          size="small"
                          color="error"
                          variant="text"
                          @click="deleteRecord(record.id)"
                        >
                          Delete
                        </v-btn>
                      </div>
                    </template>
                  </v-list-item>
                </v-list>
                <v-alert v-else-if="tableName !== 'sessionnotes'" type="info" variant="tonal">No records found.</v-alert>

                <v-dialog v-model="showCharacterNoteDialog" max-width="640">
                  <v-card>
                    <v-card-title>Add character note</v-card-title>
                    <v-card-text>
                      <v-textarea v-model="characterNoteForm.note" label="Note" variant="outlined" rows="4" autofocus />
                    </v-card-text>
                    <v-card-actions>
                      <v-spacer />
                      <v-btn variant="text" @click="showCharacterNoteDialog = false">Cancel</v-btn>
                      <v-btn color="primary" @click="addCharacterNote">Save note</v-btn>
                    </v-card-actions>
                  </v-card>
                </v-dialog>

                <v-dialog v-model="showLocationNoteDialog" max-width="640">
                  <v-card>
                    <v-card-title>Add location note</v-card-title>
                    <v-card-text>
                      <v-textarea v-model="locationNoteForm.note" label="Note" variant="outlined" rows="4" autofocus />
                    </v-card-text>
                    <v-card-actions>
                      <v-spacer />
                      <v-btn variant="text" @click="showLocationNoteDialog = false">Cancel</v-btn>
                      <v-btn color="primary" @click="addLocationNote">Save note</v-btn>
                    </v-card-actions>
                  </v-card>
                </v-dialog>

                <v-dialog v-model="showReputationDialog" max-width="640">
                  <v-card>
                    <v-card-title>Add reputation entry</v-card-title>
                    <v-card-text>
                      <v-select v-model="reputationForm.targetId" :items="characterSelectItems" label="Target character" variant="outlined" class="mb-3" />
                      <v-text-field v-model="reputationForm.adjustment" label="Adjustment" type="number" variant="outlined" class="mb-3" />
                      <v-textarea v-model="reputationForm.note" label="Note" rows="4" variant="outlined" />
                    </v-card-text>
                    <v-card-actions>
                      <v-spacer />
                      <v-btn variant="text" @click="showReputationDialog = false">Cancel</v-btn>
                      <v-btn color="primary" @click="addCharacterReputation">Save reputation</v-btn>
                    </v-card-actions>
                  </v-card>
                </v-dialog>
              </template>
            </v-card-text>
          </v-card>

          <v-btn
            v-if="(page === 'edit' || page === 'view') && canWrite && canEditCurrentTable"
            icon="mdi-plus"
            color="primary"
            size="large"
            elevation="8"
            class="edit-fab"
            @click="openCreateForCurrentView"
          />
        </v-container>

        <v-container v-else-if="page === 'settings' && authUser?.isAdministrator" class="py-6">
          <v-card>
            <v-card-title>Settings</v-card-title>
            <v-card-text>
              <div class="text-h6 mb-2">Base URL</div>
              <p class="text-medium-emphasis mb-3">Use a path prefix for reverse proxy hosting. Changes require an application restart.</p>
              <div class="d-flex flex-wrap ga-3 mb-2">
                <v-text-field v-model="baseUrlForm" label="Base URL" variant="outlined" :readonly="baseUrlLocked" hide-details />
                <v-btn color="primary" :disabled="baseUrlLocked" @click="saveSetting('baseurl', { baseUrl: baseUrlForm }, 'Base URL saved. Restart required to apply route prefix changes.')">Save base URL</v-btn>
              </div>
              <p class="text-medium-emphasis mb-4">Source: {{ baseUrlSource }}{{ baseUrlLocked ? ' (locked)' : '' }}</p>
              <div class="text-h6 mb-2">Trusted proxies</div>
              <p class="text-medium-emphasis mb-3">Enter trusted proxy IP addresses or CIDR ranges, separated by commas. Leave empty to trust no proxies. Changes apply immediately.</p>
              <div class="d-flex flex-wrap ga-3 mb-2">
                <v-text-field v-model="trustedProxiesForm" label="Trusted proxies" placeholder="192.0.2.10, 2001:db8::/32" variant="outlined" :readonly="trustedProxiesLocked" hide-details />
                <v-btn color="primary" :disabled="trustedProxiesLocked" @click="saveSetting('trusted-proxies', { trustedProxies: trustedProxiesForm }, 'Trusted proxies saved.')">Save trusted proxies</v-btn>
              </div>
              <p class="text-medium-emphasis">Source: {{ trustedProxiesSource }}{{ trustedProxiesLocked ? ' (locked)' : '' }}</p>
            </v-card-text>
          </v-card>
        </v-container>

        <v-container v-else-if="page === 'admin' && authUser?.isAdministrator" class="py-6">
          <v-card class="mb-4">
            <v-card-title>Administrator</v-card-title>
            <v-card-text>
              <div class="text-h6 mb-2">Application name</div>
              <div class="d-flex flex-wrap ga-3 mb-4">
                <v-text-field v-model="appNameForm" aria-label="Application name" label="Application name" variant="outlined" hide-details />
                <v-btn color="primary" @click="saveAppName">Save name</v-btn>
              </div>

              <div class="text-h6 mb-2">Versions</div>
              <p class="text-medium-emphasis mb-3">Versions are managed programmatically and cannot be edited from the admin interface.</p>
              <v-row>
                <v-col cols="12" md="6">
                  <v-text-field label="Application version" :model-value="versions.appVersion || 'n/a'" disabled readonly variant="outlined" />
                </v-col>
                <v-col cols="12" md="6">
                  <v-text-field label="Database version" :model-value="versions.dbVersion || 'n/a'" disabled readonly variant="outlined" />
                </v-col>
              </v-row>
            </v-card-text>
          </v-card>

          <v-card>
            <v-card-title>Users</v-card-title>
            <v-card-text>
              <v-form @submit.prevent="createUser">
                <v-row>
                  <v-col cols="12" md="4"><v-text-field v-model="newUser.name" required label="Name" variant="outlined" /></v-col>
                  <v-col cols="12" md="4"><v-text-field v-model="newUser.email" required type="email" label="Email" variant="outlined" /></v-col>
                  <v-col cols="12" md="4"><v-text-field v-model="newUser.username" label="Username" variant="outlined" /></v-col>
                  <v-col cols="12" md="4"><v-text-field v-model="newUser.password" required type="password" label="Password" variant="outlined" /></v-col>
                  <v-col cols="12" md="4"><v-checkbox v-model="newUser.canWrite" label="Write access" hide-details /></v-col>
                  <v-col cols="12" md="4"><v-checkbox v-model="newUser.isAdministrator" label="Administrator" hide-details /></v-col>
                  <v-col cols="12" md="4"><v-checkbox v-model="newUser.mustResetPassword" label="Require password reset" hide-details /></v-col>
                  <v-col cols="12"><v-btn color="primary" type="submit">Create user</v-btn></v-col>
                </v-row>
              </v-form>

              <v-divider class="my-4" />

              <v-form @submit.prevent="saveSelectedAdminUser">
                <v-card variant="tonal" class="mb-4">
                  <v-card-title>Edit existing user</v-card-title>
                  <v-card-text>
                    <v-select
                      :model-value="selectedAdminUserId"
                      label="User"
                      variant="outlined"
                      :items="adminUsers.map((user) => ({ title: user.email, value: user.id }))"
                      @update:model-value="(value) => selectAdminUser({ target: { value: value ?? '' } })"
                    />
                    <v-row v-if="selectedAdminUserId !== null">
                      <v-col cols="12" md="4"><v-text-field v-model="selectedAdminUserForm.name" required label="Name" variant="outlined" /></v-col>
                      <v-col cols="12" md="4"><v-text-field v-model="selectedAdminUserForm.email" required type="email" label="Email" variant="outlined" /></v-col>
                      <v-col cols="12" md="4"><v-text-field v-model="selectedAdminUserForm.username" label="Username" variant="outlined" /></v-col>
                      <v-col cols="12" md="4"><v-text-field v-model="selectedAdminUserForm.password" type="password" label="New password (optional)" variant="outlined" /></v-col>
                      <v-col cols="12" md="4"><v-checkbox v-model="selectedAdminUserForm.canWrite" label="Write access" hide-details /></v-col>
                      <v-col cols="12" md="4"><v-checkbox v-model="selectedAdminUserForm.isAdministrator" label="Administrator" hide-details /></v-col>
                      <v-col cols="12" md="4"><v-checkbox v-model="selectedAdminUserForm.mustResetPassword" label="Require reset" hide-details /></v-col>
                      <v-col cols="12"><v-btn color="primary" type="submit">Save user</v-btn></v-col>
                    </v-row>
                  </v-card-text>
                </v-card>
              </v-form>

              <v-list lines="two">
                <v-list-item v-for="user in adminUsers" :key="user.id">
                  <template #title>{{ user.email }}</template>
                  <template #subtitle>
                    <div class="d-flex flex-wrap ga-4 mt-1">
                      <v-checkbox
                        v-model="user.canWrite"
                        density="compact"
                        hide-details
                        label="Write"
                        @update:model-value="updateUser(user)"
                      />
                      <v-checkbox
                        v-model="user.isAdministrator"
                        density="compact"
                        hide-details
                        label="Admin"
                        @update:model-value="updateUser(user)"
                      />
                      <v-checkbox
                        v-model="user.mustResetPassword"
                        density="compact"
                        hide-details
                        label="Require reset"
                        @update:model-value="updateUser(user)"
                      />
                    </div>
                  </template>
                  <template #append>
                    <v-btn color="error" variant="text" @click="deleteUser(user)">Delete</v-btn>
                  </template>
                </v-list-item>
              </v-list>
            </v-card-text>
          </v-card>
        </v-container>
      </template>

      <v-snackbar
        :model-value="Boolean(message)"
        :color="message?.severity === 'error' ? 'error' : 'success'"
        location="bottom end"
        @update:model-value="(value) => { if (!value) message = null; }"
      >
        {{ message?.text }}
        <template #actions>
          <v-btn icon="mdi-close" variant="text" @click="message = null" />
        </template>
      </v-snackbar>
    </v-main>
  </v-app>
</template>

<style scoped>
.auth-card {
  max-width: 420px;
}

.user-name {
  opacity: .9;
}

  .edit-fab {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 20;
}

.v-navigation-drawer--rail:not(.v-navigation-drawer--expanded) :deep(.v-list-item__content),
.v-navigation-drawer--rail:not(.v-navigation-drawer--expanded) :deep(.v-list-item__spacer) {
  display: none;
}

.entity-image-actions {
  flex: 0 0 auto;
}

.entity-image-thumbnail {
  border-radius: 4px;
}
</style>
