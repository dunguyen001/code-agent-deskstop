/**
 * Tool schemas compatible with OpenAI/Groq function calling.
 * These define the available tools that the LLM can call.
 */

export interface ToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, any>;
      required: string[];
    };
  };
}

// File operations
export const READ_FILE_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'read_file',
    description:
      'Read file contents with optional line range. REQUIRED before edit_file. Use to check if files exist and examine current code before making changes. Example: {"file_path": "src/app.js", "start_line": 10, "end_line": 20}',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Relative path to file (no leading /).'},
        start_line: { type: 'integer', description: 'Start line (1-indexed)', minimum: 1 },
        end_line: { type: 'integer', description: 'End line (1-indexed)', minimum: 1 },
      },
      required: ['file_path'],
    },
  },
};

export const CREATE_FILE_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'create_file',
    description:
      'Create NEW files or directories that DO NOT EXIST. Check existence via list_files or read_file before creating. If file exists, use edit_file instead. Set overwrite=true only if explicitly needed.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Relative path to create.' },
        content: { type: 'string', description: 'File content (empty for directory).'},
        file_type: { type: 'string', enum: ['file', 'directory'], default: 'file' },
        overwrite: { type: 'boolean', default: false },
      },
      required: ['file_path', 'content'],
    },
  },
};

export const EDIT_FILE_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'edit_file',
    description:
      'Modify EXISTING files by exact text replacement. MANDATORY: Always read_file first. The old_text must match exactly including whitespace.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Relative file path.' },
        old_text: { type: 'string', description: 'Exact text to replace.' },
        new_text: { type: 'string', description: 'Replacement text.' },
        replace_all: { type: 'boolean', default: false },
      },
      required: ['file_path', 'old_text', 'new_text'],
    },
  },
};

export const DELETE_FILE_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'delete_file',
    description: 'Remove files or directories. Use with caution. For directories, set recursive=true.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string', description: 'Relative path to delete.' },
        recursive: { type: 'boolean', default: false },
      },
      required: ['file_path'],
    },
  },
};

// Information tools
export const LIST_FILES_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'list_files',
    description: 'Browse directory contents and file structure. Use to explore project layout and check existence.',
    parameters: {
      type: 'object',
      properties: {
        directory: { type: 'string', description: 'Relative directory path', default: '.' },
        pattern: { type: 'string', description: 'Glob pattern', default: '*' },
        recursive: { type: 'boolean', default: false },
        show_hidden: { type: 'boolean', default: false },
      },
      required: [],
    },
  },
};

export const SEARCH_FILES_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'search_files',
    description: 'Find text patterns in files across the codebase.',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Text or regex' },
        file_pattern: { type: 'string', default: '*' },
        directory: { type: 'string', default: '.' },
        case_sensitive: { type: 'boolean', default: false },
        pattern_type: { type: 'string', enum: ['substring', 'regex', 'exact', 'fuzzy'], default: 'substring' },
        file_types: { type: 'array', items: { type: 'string' } },
        exclude_dirs: { type: 'array', items: { type: 'string' } },
        exclude_files: { type: 'array', items: { type: 'string' } },
        max_results: { type: 'integer', default: 100, minimum: 1, maximum: 1000 },
        context_lines: { type: 'integer', default: 0, minimum: 0, maximum: 10 },
        group_by_file: { type: 'boolean', default: false },
      },
      required: ['pattern'],
    },
  },
};

// Task tools
export const CREATE_TASKS_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'create_tasks',
    description: 'Break down complex requests into organized task lists.',
    parameters: {
      type: 'object',
      properties: {
        user_query: { type: 'string' },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              description: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'], default: 'pending' },
            },
            required: ['id', 'description'],
          },
        },
      },
      required: ['user_query', 'tasks'],
    },
  },
};

export const UPDATE_TASKS_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'update_tasks',
    description: 'Update task progress and status.',
    parameters: {
      type: 'object',
      properties: {
        task_updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              notes: { type: 'string' },
            },
            required: ['id', 'status'],
          },
        },
      },
      required: ['task_updates'],
    },
  },
};

// Command execution (always dangerous — needs approval)
export const EXECUTE_COMMAND_SCHEMA: ToolSchema = {
  type: 'function',
  function: {
    name: 'execute_command',
    description:
      'Run shell commands, scripts, or code. Use only for short-lived commands that exit. Avoid long-running servers.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        command_type: { type: 'string', enum: ['bash', 'python', 'setup', 'run'] },
        working_directory: { type: 'string' },
        timeout: { type: 'integer', minimum: 1, maximum: 300 },
      },
      required: ['command', 'command_type'],
    },
  },
};

export const ALL_TOOL_SCHEMAS = [
  READ_FILE_SCHEMA,
  CREATE_FILE_SCHEMA,
  EDIT_FILE_SCHEMA,
  DELETE_FILE_SCHEMA,
  SEARCH_FILES_SCHEMA,
  LIST_FILES_SCHEMA,
  CREATE_TASKS_SCHEMA,
  UPDATE_TASKS_SCHEMA,
  EXECUTE_COMMAND_SCHEMA,
];

export const SAFE_TOOLS = ['read_file', 'list_files', 'search_files', 'create_tasks', 'update_tasks'];
export const APPROVAL_REQUIRED_TOOLS = ['create_file', 'edit_file'];
export const DANGEROUS_TOOLS = ['delete_file', 'execute_command'];

