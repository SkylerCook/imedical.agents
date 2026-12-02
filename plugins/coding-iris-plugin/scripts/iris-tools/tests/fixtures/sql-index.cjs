'use strict';

function sqlIndexFixture(name = 'Demo.Events', global = '^DemoEvents') {
  const sub = (n, value) => '<Subscript name="' + n + '"><Expression>' + value + '</Expression></Subscript>';
  const id = n => '<RowIdSpec name="1"><Expression>{L' + n + '}</Expression><Field>EntryKey</Field></RowIdSpec>';
  const index = '<SQLMap name="IndexActive"><Condition>({State}="A")</Condition><ConditionFields>State</ConditionFields>' +
    '<Global>' + global + '</Global><PopulationType>conditional</PopulationType>' + id(4) +
    sub(1, '0') + sub(2, '"Active"') + sub(3, '{State}') + sub(4, '{EntryKey}') + '<Type>index</Type></SQLMap>';
  const rows = '<SQLMap name="Rows"><Data name="State"><Delimiter>"^"</Delimiter><Piece>1</Piece></Data>' +
    '<Global>' + global + '</Global>' + id(1) + sub(1, '{EntryKey}') + sub(2, '"Rows"') + '<Type>data</Type></SQLMap>';
  const baseline = ['Class ' + name + ' Extends %Persistent [ StorageStrategy = SQLStorage ]', '{',
    'Property EntryKey As %Integer;', 'Property State As %String;', 'Index Key On EntryKey [ IdKey, Unique ];',
    'Storage SQLStorage', '{', rows, '<Type>%Storage.SQL</Type>', '}', '}', ''].join('\n');
  return {baseline, index, candidate: baseline.replace(rows, index + '\n' + rows)};
}

module.exports = {sqlIndexFixture};
