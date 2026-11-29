Feature: Permanent deletion from Trash

  Deleting from Trash removes entries from the saved data, so they do not
  return when the view state stored on this device is reset.

  Scenario Outline: Deleting a to-do from Trash using the <action> deletes it from the data
    Given Trash contains the to-dos "Old task" and "Kept task"
    When I go to the Trash
    And I delete "Old task" from Trash using the "<action>"
    And I reset the view state on this device and restart the app
    And I go to the Trash
    Then "Kept task" is still in Trash
    And "Old task" is absent from Trash

    Examples:
      | action        |
      | selection bar |
      | task editor   |

  Scenario: Empty Trash deletes every entry from the data
    Given Trash contains the to-dos "Old task" and "Kept task"
    When I go to the Trash
    And I empty the Trash
    And I reset the view state on this device and restart the app
    And I go to the Trash
    Then the Trash is empty

  Scenario: Empty Trash with a filter deletes only the shown entries
    Given Trash contains the to-do "Work task" tagged "Work" and the to-do "Home task"
    When I go to the Trash
    And I select the "Work" filter chip
    And I empty the Trash
    And I reset the view state on this device and restart the app
    And I go to the Trash
    Then "Home task" is still in Trash
    And "Work task" is absent from Trash

  Scenario: Deleting a project from Trash also deletes its to-dos
    Given Trash contains the project "Old project" with the open to-do "Project task" and the trashed to-do "Trashed project task"
    When I go to the Trash
    And I swipe left on the trash row "Old project"
    And I choose Delete for the selected trash rows
    Then the Trash is empty
    When I reset the view state on this device and restart the app
    And I go to the Trash
    Then the Trash is empty
    When I go to the Next
    Then the list is empty

  Scenario: Deleting a reference list from Trash also deletes its items
    Given Trash contains the reference list "Old list" with the item "List item" and the trashed item "Trashed list item"
    When I go to the Trash
    And I swipe left on the trash row "Old list"
    And I choose Delete for the selected trash rows
    Then the Trash is empty
    When I reset the view state on this device and restart the app
    And I go to the Trash
    Then the Trash is empty
    When I go to the Inbox
    Then the list is empty

  Scenario Outline: Deleting a reference item from Trash using the <action> deletes it from the data
    Given Trash contains the items "Old item" and "Kept item" of the reference list "Notes"
    When I go to the Trash
    And I delete "Old item" from Trash using the "<action>"
    And I reset the view state on this device and restart the app
    And I go to the Trash
    Then "Kept item" is still in Trash
    And "Old item" is absent from Trash

    Examples:
      | action        |
      | selection bar |
      | item editor   |
