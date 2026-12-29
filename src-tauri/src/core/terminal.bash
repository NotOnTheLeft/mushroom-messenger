[[ $- == *i* && -n $BASH_VERSION ]] || return 1
if (( BASH_VERSINFO[0]*100 + BASH_VERSINFO[1] < 44 )); then echo 'Requires Bash 4.4+'; return 1; fi
@COMMON@
_mt_end() {
    local result=$? line name
    if [[ -n ${_mt_started-} ]]; then
        line=$(HISTTIMEFORMAT= builtin history 1)
        name=other
        if [[ $line =~ ^[[:space:]]*([0-9]+)[*[:space:]]+[[:space:]]*([^[:space:]]+) && ${BASH_REMATCH[1]} != "${_mt_last-}" ]]; then
            _mt_last=${BASH_REMATCH[1]}
            name=${BASH_REMATCH[2]}
        fi
        _mt_report "$name" "$((SECONDS - _mt_started))" "$result"
        _mt_next_id
        unset _mt_started
    fi
    return "$result"
}
if [[ -z ${_mt_installed-} ]]; then
    _mt_installed=1
    _mt_empty=''
    PS0='${_mt_empty:0:(_mt_started=SECONDS,0)}'"${PS0-}"
    if [[ $(declare -p PROMPT_COMMAND 2>/dev/null) == 'declare -a '* ]]; then
        PROMPT_COMMAND=(_mt_end "${PROMPT_COMMAND[@]}")
    else
        PROMPT_COMMAND="_mt_end${PROMPT_COMMAND:+; $PROMPT_COMMAND}"
    fi
fi
