<?php

namespace Wexample\SymfonyLoader\Tests\Unit\Helper;

use PHPUnit\Framework\TestCase;
use Wexample\SymfonyLoader\Helper\AgentToolNoticeHelper;

/**
 * Of the notices a tool declares, the ones an answer calls for: by what it
 * holds, by the code it failed on.
 */
class AgentToolNoticeHelperTest extends TestCase
{
    private const array ANSWER = [
        'count' => 'count said',
        'partial' => 'partial said',
        'saved=false' => 'not saved said',
        'components=[]' => 'nothing found said',
        'already_here=true' => 'already here said',
    ];

    private const array ERRORS = [
        'unknown_column' => 'unknown column said',
        'row_not_shown' => 'row not shown said',
    ];

    public function testANoticeIsSaidWhenTheAnswerHoldsItsKey(): void
    {
        $this->assertSame(
            ['count said'],
            AgentToolNoticeHelper::matching([['rows' => [['row' => '1']], 'count' => 1]], self::ANSWER, self::ERRORS),
        );
        // At any depth of what was answered.
        $this->assertSame(
            ['count said', 'partial said'],
            AgentToolNoticeHelper::matching([['table' => ['count' => 3, 'partial' => ['shown' => 3, 'total' => 9]]]], self::ANSWER, self::ERRORS),
        );
    }

    public function testAKeyWithItsValueAsksForThatValue(): void
    {
        $this->assertSame(['not saved said'], AgentToolNoticeHelper::matching([['value' => 'a', 'saved' => false]], self::ANSWER, []));
        $this->assertSame([], AgentToolNoticeHelper::matching([['value' => 'a', 'saved' => true]], self::ANSWER, []));
        $this->assertSame(['nothing found said'], AgentToolNoticeHelper::matching([['components' => []]], self::ANSWER, []));
        $this->assertSame([], AgentToolNoticeHelper::matching([['components' => [['id' => 'a']]]], self::ANSWER, []));
        $this->assertSame(['already here said'], AgentToolNoticeHelper::matching([['already_here' => true]], self::ANSWER, []));
    }

    public function testAnErrorIsSaidByItsCode(): void
    {
        $this->assertSame(
            ['unknown column said'],
            AgentToolNoticeHelper::matching([['column' => 'x', 'error' => 'unknown_column']], self::ANSWER, self::ERRORS),
        );
        // A code nothing is declared for, a plain value: nothing to say.
        $this->assertSame([], AgentToolNoticeHelper::matching([['error' => 'other'], 'done', null], self::ANSWER, self::ERRORS));
    }
}
