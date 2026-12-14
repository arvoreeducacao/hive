[ -f "$HOME/.zshrc" ] && source "$HOME/.zshrc"
if command -v starship >/dev/null 2>&1; then
  export STARSHIP_CONFIG="$ZDOTDIR/../starship.toml"
  eval "$(starship init zsh)"
else
  __hive_prompt() {
    local branch=$(git branch --show-current 2>/dev/null)
    [ -n "$branch" ] && branch=" on $branch"
    PROMPT="%F{magenta}hive%f %F{blue}%~%f%F{green}${branch}%f %# "
  }
  precmd_functions+=(__hive_prompt)
fi
