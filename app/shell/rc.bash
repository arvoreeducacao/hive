[ -f /etc/bash.bashrc ] && source /etc/bash.bashrc
[ -f "$HOME/.bashrc" ] && source "$HOME/.bashrc"
__hive_rc_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if command -v starship >/dev/null 2>&1; then
  export STARSHIP_CONFIG="$__hive_rc_dir/starship.toml"
  eval "$(starship init bash)"
else
  __hive_prompt() {
    local status=$?
    if declare -F _direnv_hook >/dev/null 2>&1; then _direnv_hook; fi
    local branch=""
    branch=$(git branch --show-current 2>/dev/null)
    [ -n "$branch" ] && branch=" on $branch"
    PS1="\[\033[35m\]hive\[\033[0m\] \[\033[1;34m\]\w\[\033[0m\]\[\033[32m\]${branch}\[\033[0m\] \$ "
    return $status
  }
  PROMPT_COMMAND=__hive_prompt
fi
unset __hive_rc_dir
