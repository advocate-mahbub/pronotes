import { describe, it, expect, afterEach } from 'vitest';
import { parseWordList, setWordList, removeWordList, setListOrder, listWords, setDictionary, clearDictionary } from '../../src/suggest/dictionary';
import { suggest, emptyBank } from '../../src/suggest';

// decisions.md 103: the owner's own word lists in suggestions, in the order chosen, each on or off
afterEach(() => { removeWordList('u:a'); removeWordList('u:b'); clearDictionary(); setListOrder(['bn']); });

describe('imported word lists', () => {
  it('a file becomes a clean list: lines, spaces, commas; য় as one letter; each word once', () => {
    expect(parseWordList('নালিশী, নালিশী\nবিবাদী  দায়ের\n“তফসিল”। a Plaint x')).toEqual(['Plaint', 'তফসিল', 'দায়ের', 'নালিশী', 'বিবাদী']);
  });
  it('lists that are on give words, in their order; one that is off gives none', () => {
    setDictionary('নামজারি\nনামপত্তন\n');
    setWordList('u:a', 'নামজারিকৃত');
    setListOrder(['u:a', 'bn']);
    expect(listWords('নাম').map(([w, i]) => [w, i])).toEqual([['নামজারিকৃত', 0], ['নামজারি', 1], ['নামপত্তন', 1]]);
    setListOrder(['bn']);
    expect(listWords('নাম').map(([w]) => w)).not.toContain('নামজারিকৃত');
  });
  it('English words in a list are offered whatever the case typed', () => {
    setWordList('u:b', 'Plaintiff plaint');
    setListOrder(['u:b']);
    expect(suggest(emptyBank(), 'pla')).toEqual(expect.arrayContaining(['plaintiff', 'plaint']));
  });
  it('the first list ranks above the second in suggestions', () => {
    setWordList('u:a', 'ঝঞ্ঝাট');
    setWordList('u:b', 'ঝঞ্ঝাবাত');
    setListOrder(['u:b', 'u:a']);
    expect(suggest(emptyBank(), 'ঝঞ্ঝা').slice(0, 2)).toEqual(['ঝঞ্ঝাবাত', 'ঝঞ্ঝাট']);
    setListOrder(['u:a', 'u:b']);
    expect(suggest(emptyBank(), 'ঝঞ্ঝা').slice(0, 2)).toEqual(['ঝঞ্ঝাট', 'ঝঞ্ঝাবাত']);
  });
});
