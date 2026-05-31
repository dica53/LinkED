// IPC channel constants shared between main process and preload

export const RUST_GET_STATUS = 'rust:getStatus';
export const RUST_RESTART = 'rust:restart';
export const RUST_STATUS_UPDATE = 'rust:status';

export const FS_OPEN_FILE = 'fs:openFile';
export const FS_SAVE_FILE = 'fs:saveFile';
export const FS_SAVE_FILE_AS = 'fs:saveFileAs';
export const FS_READ_FILE = 'fs:readFile';
export const FS_WRITE_FILE = 'fs:writeFile';
export const FS_GET_LAST_OPENED = 'fs:getLastOpenedPath';
export const FS_SET_LAST_OPENED = 'fs:setLastOpenedPath';
export const FS_READ_FILE_BINARY = 'fs:readFileBinary';
export const FS_PICK_FILE_PATH = 'fs:pickFilePath';

export const DEBUG_LOG_WRITE = 'debugLog:write';
export const DEBUG_LOG_GET_INFO = 'debugLog:getInfo';

export const COLOR_SCHEME_GET = 'colorScheme:get';
export const COLOR_SCHEME_SET = 'colorScheme:set';

// Song config CRUD
export const SONG_CONFIG_GET = 'songConfig:get';
export const SONG_CONFIG_LIST = 'songConfig:list';
export const SONG_CONFIG_SAVE = 'songConfig:save';
export const SONG_CONFIG_DELETE = 'songConfig:delete';
export const SONG_FOLLOW_SET_ENABLED = 'songConfig:setFollowEnabled';
export const SONG_PROFILE_REFRESH = 'songConfig:refreshProfile';

// Music library
export const MUSIC_LIBRARY_GET_ROOT = 'musicLibrary:getRoot';
export const MUSIC_LIBRARY_SET_ROOT = 'musicLibrary:setRoot';
export const MUSIC_LIBRARY_PICK_ROOT = 'musicLibrary:pickRoot';
export const MUSIC_LIBRARY_SCAN = 'musicLibrary:scan';
export const MUSIC_LIBRARY_GET_INDEX_INFO = 'musicLibrary:getIndexInfo';
export const MUSIC_LIBRARY_SCAN_PROGRESS = 'musicLibrary:scanProgress';
export const MUSIC_LIBRARY_RESOLVE = 'musicLibrary:resolveAudio';
