[[ -n $ZSH_VERSION && -o interactive ]] || return 1
autoload -Uz add-zsh-hook
@COMMON@
_mt_begin() {
    _mt_name=${1%%[[:space:]]*}
    _mt_started=$SECONDS
}
_mt_end() {
    local result=$?
    if [[ -n $_mt_started ]]; then
        _mt_report "$_mt_name" "$((SECONDS - _mt_started))" "$result"
        _mt_next_id
        unset _mt_started
    fi
    return 0
}
add-zsh-hook preexec _mt_begin
add-zsh-hook precmd _mt_end
