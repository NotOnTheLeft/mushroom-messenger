_mt_next_id() { export MUSHROOM_TERMINAL_ID="$$-$RANDOM-$RANDOM-$RANDOM"; }
_mt_next_id
_mt_report() {
    local tool=other name=$1 elapsed=$2 result=$3
    name=${name##*/}
    name=${name%.exe}
    case "$name" in
        kimi-code) name=kimi ;;
        qwen-code) name=qwen ;;
        kiro) name=kiro-cli ;;
    esac
    case "$name" in
        codex|claude) return 0 ;;
        opencode|gemini|aider|qwen|copilot|cursor-agent|kiro-cli|goose|kimi|cline|vibe|crush|amp|pi) tool=$name ;;
        *)
            [[ @MODE@ == ai || ( @MODE@ == smart && elapsed -lt 10 ) ]] && return 0
            [[ $name == curl ]] && tool=curl ;;
    esac
    @EXE@ --hook --source terminal --connection @CONNECTION@ --tool "$tool" --seconds "$elapsed" --result "$result" </dev/null >/dev/null 2>&1 || :
}
