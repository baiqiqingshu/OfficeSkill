package {{PACKAGE}};

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.fail;

@ExtendWith(MockitoExtension.class)
class {{CLASS}}Test {
    // Declare @Mock collaborators matching the real constructor.
    @InjectMocks
    private {{CLASS}} subject;

    @Test
    void shouldEnforceBusinessRule() {
        fail("TODO: arrange inputs, invoke subject, assert the required outcome");
    }
}
