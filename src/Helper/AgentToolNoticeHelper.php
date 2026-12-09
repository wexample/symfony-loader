<?php

namespace Wexample\SymfonyLoader\Helper;

/**
 * The notices of a tool that an answer calls for. A tool says, beside what it
 * is for, how to read what it answers: by what the answer holds (`answer` —
 * a key, `partial`, or a key and its value written as JSON, `saved=false`,
 * `components=[]`) and by the code it failed on (`errors`). Only those an
 * answer holds are said with it: a notice is read when it serves.
 */
class AgentToolNoticeHelper
{
    /** What an answer that failed names its code under. */
    final public const string KEY_ERROR = 'error';

    /**
     * @param array<int, mixed>     $results The answer: what each call of the tool gave.
     * @param array<string, string> $answer  Notices by what the answer holds.
     * @param array<string, string> $errors  Notices by error code.
     *
     * @return list<string> Each once, the errors first, in the order they are declared.
     */
    public static function matching(array $results, array $answer, array $errors): array
    {
        $notices = [];

        foreach ($errors as $code => $notice) {
            if (self::holds($results, self::KEY_ERROR, $code)) {
                $notices[] = $notice;
            }
        }

        foreach ($answer as $held => $notice) {
            [$key, $value] = array_pad(explode('=', (string) $held, 2), 2, null);

            if (null === $value ? self::holdsKey($results, $key) : self::holds($results, $key, json_decode($value, true))) {
                $notices[] = $notice;
            }
        }

        return array_values(array_unique($notices));
    }

    /** Whether a key stands anywhere in what was answered, at any depth. */
    private static function holdsKey(mixed $data, string $key): bool
    {
        if (! is_array($data)) {
            return false;
        }

        if (array_key_exists($key, $data)) {
            return true;
        }

        return array_any($data, static fn (mixed $value): bool => self::holdsKey($value, $key));
    }

    /** Whether a key stands somewhere with that value. */
    private static function holds(mixed $data, string $key, mixed $value): bool
    {
        if (! is_array($data)) {
            return false;
        }

        if (array_key_exists($key, $data) && $data[$key] === $value) {
            return true;
        }

        return array_any($data, static fn (mixed $held): bool => self::holds($held, $key, $value));
    }
}
