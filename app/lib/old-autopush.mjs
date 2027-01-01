export const END_OLD_AUTOPUSH = [
  "case \"$(tmux list-panes -s -t =autopush -F '#{pane_start_command}' 2>/dev/null)\" in",
  "  *autopush.mjs*) tmux kill-session -t =autopush 2>/dev/null ;;",
  "esac",
  'rm -f "${HIVE_HOME:-$HOME/.hive}/autopush-state"',
  "true"
].join("\n");
